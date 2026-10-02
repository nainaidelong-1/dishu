//! Bounded, read-only Git inspection within an already loaded workspace.
use crate::storage::{paths, WorkspaceState};
use serde::Serialize;
use std::{
    io::Read,
    path::Path,
    process::{Command, Stdio},
    sync::{atomic::{AtomicBool, Ordering}, Arc},
    thread,
    time::{Duration, Instant},
};
use tauri::State;

const OUTPUT_LIMIT: usize = 2 * 1024 * 1024;
const DIFF_LIMIT: usize = 1024 * 1024;
const ENTRY_LIMIT: usize = 2000;
const TIME_LIMIT: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitEntry {
    pub path: String,
    pub old_path: Option<String>,
    pub index_status: String,
    pub worktree_status: String,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub available: bool,
    pub reason: Option<String>,
    pub branch: String,
    pub entries: Vec<GitEntry>,
    pub truncated: bool,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitDiff {
    pub path: String,
    pub text: String,
    pub binary: bool,
    pub truncated: bool,
}
struct GitOutput { success: bool, code: Option<i32>, stdout: Vec<u8>, stderr: Vec<u8> }

fn git_command(root: &Path, args: &[&str]) -> Command {
    let mut command = Command::new("git");
    command.current_dir(root).args([
        "--no-pager", "--no-optional-locks", "--literal-pathspecs",
        "-c", "core.quotepath=false", "-c", "core.fsmonitor=false",
        "-c", "core.untrackedCache=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0",
        "-c", "diff.external=", "-c", "color.ui=false",
    ]).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // Environment overrides must not redirect inspection to a different repository or index.
    for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_EXTERNAL_DIFF", "GIT_DIFF_OPTS"] { command.env_remove(name); }
    command.env("GIT_TERMINAL_PROMPT", "0").env("GIT_OPTIONAL_LOCKS", "0").env("GIT_PAGER", "cat");
    #[cfg(windows)] { use std::os::windows::process::CommandExt; command.creation_flags(0x08000000); }
    command
}

fn read_bounded(mut stream: impl Read, limit: usize, exceeded: Arc<AtomicBool>) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new(); let mut buffer = [0; 8192];
    loop {
        let count = stream.read(&mut buffer).map_err(|error| error.to_string())?;
        if count == 0 { break; }
        let keep = count.min(limit.saturating_sub(bytes.len()));
        bytes.extend_from_slice(&buffer[..keep]);
        if keep < count { exceeded.store(true, Ordering::Relaxed); }
    }
    Ok(bytes)
}

fn run_raw(root: &Path, args: &[&str], limit: usize) -> Result<GitOutput, String> {
    let mut child = git_command(root, args).spawn().map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound { "未找到 Git，请安装 Git 后重试".into() } else { format!("Git 无法启动：{error}") }
    })?;
    let exceeded = Arc::new(AtomicBool::new(false));
    let stdout = child.stdout.take().ok_or("Git 输出不可用")?;
    let stderr = child.stderr.take().ok_or("Git 错误输出不可用")?;
    let flag = exceeded.clone(); let output = thread::spawn(move || read_bounded(stdout, limit, flag));
    let flag = exceeded.clone(); let errors = thread::spawn(move || read_bounded(stderr, 64 * 1024, flag));
    let start = Instant::now(); let mut failure = None;
    let exit = loop {
        if exceeded.load(Ordering::Relaxed) || start.elapsed() > TIME_LIMIT {
            failure = Some(if exceeded.load(Ordering::Relaxed) { "Git 输出过大，请缩小加载的目录或查看单个文件" } else { "Git 检查超过 10 秒，请稍后重试" }.to_string());
            let _ = child.kill(); break child.wait();
        }
        match child.try_wait() {
            Ok(Some(exit)) => break Ok(exit),
            Ok(None) => thread::sleep(Duration::from_millis(20)),
            Err(error) => { let _ = child.kill(); let _ = child.wait(); break Err(error); }
        }
    };
    let stdout = output.join().map_err(|_| "Git 输出读取失败")??;
    let stderr = errors.join().map_err(|_| "Git 错误读取失败")??;
    if exceeded.load(Ordering::Relaxed) { return Err("Git 输出过大，请缩小加载的目录或查看单个文件".into()); }
    if let Some(error) = failure { return Err(error); }
    let exit = exit.map_err(|error| error.to_string())?;
    Ok(GitOutput { success: exit.success(), code: exit.code(), stdout, stderr })
}

fn filter_overrides(bytes: &[u8]) -> Result<Vec<String>, String> {
    let mut names = std::collections::BTreeSet::new();
    for record in bytes.split(|byte| *byte == 0).filter(|record| !record.is_empty()) {
        let key = text(record)?;
        let (filter, option) = key.rsplit_once('.').ok_or("Git 过滤器配置格式无效")?;
        if !filter.starts_with("filter.") || !matches!(option, "clean" | "process" | "required")
            || filter.len() > 512 || filter.chars().any(char::is_control) { return Err("Git 过滤器配置无法安全禁用".into()); }
        names.insert(filter.to_string());
        if names.len() > 256 { return Err("Git 过滤器配置过多，无法安全查看差异".into()); }
    }
    Ok(names.into_iter().flat_map(|name| [format!("{name}.clean="), format!("{name}.process="), format!("{name}.required=false")]).collect())
}

fn run(root: &Path, args: &[&str], limit: usize) -> Result<GitOutput, String> {
    // status/diff may invoke .gitattributes clean/process filters while comparing the worktree.
    // Config lookup is a Git builtin and does not convert files or invoke those programs.
    let configured = run_raw(root, &["config", "--null", "--name-only", "--get-regexp", r"^filter\..*\.(clean|process|required)$"], OUTPUT_LIMIT)?;
    if !configured.success && configured.code != Some(1) { return Err(git_error(&configured)); }
    let overrides = filter_overrides(&configured.stdout)?;
    let mut safe_args = Vec::new();
    for option in &overrides { safe_args.extend(["-c", option.as_str()]); }
    safe_args.extend_from_slice(args);
    run_raw(root, &safe_args, limit)
}

fn text(bytes: &[u8]) -> Result<String, String> { String::from_utf8(bytes.to_vec()).map_err(|_| "Git 返回了无法识别的文件名编码".into()) }
fn trim_line(bytes: &[u8]) -> Result<String, String> { Ok(text(bytes)?.trim_end_matches(['\r', '\n']).to_string()) }
fn git_error(output: &GitOutput) -> String { format!("Git 检查失败：{}", String::from_utf8_lossy(&output.stderr).trim()) }
fn local_path(path: &str, prefix: &str) -> Option<String> {
    let local = path.strip_prefix(prefix)?;
    if local.is_empty() || paths::ensure_inside(local).ok().as_deref() != Some(local) { return None; }
    Some(local.to_string())
}

fn parse_status(bytes: &[u8], prefix: &str) -> Result<(Vec<GitEntry>, bool), String> {
    let mut records = bytes.split(|byte| *byte == 0); let mut entries = Vec::new(); let mut truncated = false;
    while let Some(record) = records.next() {
        if record.is_empty() { continue; }
        if record.len() < 4 || record[2] != b' ' { return Err("Git 状态格式无效".into()); }
        let path = text(&record[3..])?;
        let renamed = matches!(record[0], b'R' | b'C') || matches!(record[1], b'R' | b'C');
        let old_path = if renamed {
            let previous = records.next().filter(|value| !value.is_empty()).ok_or("Git 重命名记录不完整")?;
            Some(text(previous)?)
        } else { None };
        let Some(path) = local_path(&path, prefix) else { continue; };
        if entries.len() >= ENTRY_LIMIT { truncated = true; continue; }
        entries.push(GitEntry { path, old_path: old_path.and_then(|path| local_path(&path, prefix)), index_status: (record[0] as char).to_string(), worktree_status: (record[1] as char).to_string() });
    }
    Ok((entries, truncated))
}

fn unavailable(reason: String) -> GitStatus { GitStatus { available: false, reason: Some(reason), branch: String::new(), entries: vec![], truncated: false } }
fn inspect_status(root: &Path) -> Result<GitStatus, String> {
    let inside = match run(root, &["rev-parse", "--is-inside-work-tree"], OUTPUT_LIMIT) { Ok(output) => output, Err(error) if error.contains("未找到 Git") => return Ok(unavailable(error)), Err(error) => return Err(error) };
    if !inside.success || trim_line(&inside.stdout)? != "true" { return Ok(unavailable("当前文件夹不在 Git 工作区中".into())); }
    let prefix = run(root, &["rev-parse", "--show-prefix"], OUTPUT_LIMIT)?;
    if !prefix.success { return Err(git_error(&prefix)); }
    let prefix = trim_line(&prefix.stdout)?;
    let branch = run(root, &["symbolic-ref", "--quiet", "--short", "HEAD"], OUTPUT_LIMIT)?;
    let branch = if branch.success { trim_line(&branch.stdout)? } else {
        let output = run(root, &["rev-parse", "--short", "HEAD"], OUTPUT_LIMIT)?;
        if output.success { format!("分离 HEAD · {}", trim_line(&output.stdout)?) } else { "尚无提交".into() }
    };
    let output = run(root, &["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=all", "--", "."], OUTPUT_LIMIT)?;
    if !output.success { return Err(git_error(&output)); }
    let (entries, truncated) = parse_status(&output.stdout, &prefix)?;
    Ok(GitStatus { available: true, reason: None, branch, entries, truncated })
}

fn inspect_diff(root: &Path, path: &str) -> Result<GitDiff, String> {
    let normalized = paths::ensure_inside(path).map_err(|error| error.to_string())?;
    if normalized.is_empty() || normalized != path { return Err("请选择工作区内的一个文件".into()); }
    let target = paths::resolve(root, path).map_err(|error| error.to_string())?;
    if target.is_dir() { return Err("目录无法显示文件差异".into()); }
    let status = inspect_status(root)?;
    if !status.available { return Err(status.reason.unwrap_or_else(|| "Git 不可用".into())); }
    let entry = status.entries.iter().find(|entry| entry.path == path);
    if entry.is_some_and(|entry| entry.index_status == "?" && entry.worktree_status == "?") {
        let mut bytes = Vec::new();
        std::fs::File::open(target).map_err(|error| error.to_string())?.take(DIFF_LIMIT as u64 + 1).read_to_end(&mut bytes).map_err(|error| error.to_string())?;
        let truncated = bytes.len() > DIFF_LIMIT; bytes.truncate(DIFF_LIMIT);
        let binary = bytes.contains(&0);
        let content = if binary { "二进制文件，无法显示文本差异".into() } else {
            let source = String::from_utf8_lossy(&bytes);
            format!("未跟踪文件（尚未加入 Git）\n{}", source.lines().map(|line| format!("+{line}\n")).collect::<String>())
        };
        return Ok(GitDiff { path: path.into(), text: content, binary, truncated });
    }
    let head = run(root, &["rev-parse", "--verify", "HEAD"], OUTPUT_LIMIT)?;
    let mut args = vec!["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--relative", "--ignore-submodules=all", "--unified=3"];
    if head.success { args.push("HEAD"); } else { args.push("--cached"); }
    args.extend(["--", path]);
    let output = run(root, &args, DIFF_LIMIT)?;
    if !output.success { return Err(git_error(&output)); }
    let mut content = String::from_utf8_lossy(&output.stdout).to_string();
    if !head.success {
        let output = run(root, &["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--relative", "--ignore-submodules=all", "--unified=3", "--", path], DIFF_LIMIT)?;
        if !output.success { return Err(git_error(&output)); }
        if !output.stdout.is_empty() { content.push_str("\n工作区相对于暂存区的改动：\n"); content.push_str(&String::from_utf8_lossy(&output.stdout)); }
    }
    let binary = content.lines().any(|line| line.starts_with("Binary files "));
    if content.is_empty() { content = "此文件相对于 HEAD 没有文本差异".into(); }
    Ok(GitDiff { path: path.into(), text: content, binary, truncated: false })
}

#[tauri::command]
pub async fn git_status(state: State<'_, WorkspaceState>, root: String) -> Result<GitStatus, String> {
    let root = state.root(&root).map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || inspect_status(&root)).await.map_err(|error| error.to_string())?
}
#[tauri::command]
pub async fn git_diff(state: State<'_, WorkspaceState>, root: String, path: String) -> Result<GitDiff, String> {
    let root = state.root(&root).map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || inspect_diff(&root, &path)).await.map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    fn git(root: &Path, args: &[&str]) { let output = run(root, args, OUTPUT_LIMIT).unwrap(); assert!(output.success, "{}", git_error(&output)); }
    fn repository() -> tempfile::TempDir {
        let root = tempfile::tempdir().unwrap();
        git(root.path(), &["init", "--quiet"]);
        git(root.path(), &["config", "user.name", "mdreader test"]); git(root.path(), &["config", "user.email", "test@example.invalid"]);
        root
    }
    #[test] fn porcelain_preserves_unicode_newlines_and_rename_order() {
        let (entries, truncated) = parse_status("R  docs/新 文件.md\0docs/旧 文件.md\0?? docs/line\nname.md\0 M elsewhere.md\0".as_bytes(), "docs/").unwrap();
        assert!(!truncated); assert_eq!(entries.len(), 2); assert_eq!(entries[0].path, "新 文件.md"); assert_eq!(entries[0].old_path.as_deref(), Some("旧 文件.md")); assert_eq!(entries[1].path, "line\nname.md");
    }
    #[test] fn status_limits_entries_and_rejects_malformed_records() {
        let bytes = (0..ENTRY_LIMIT + 2).map(|number| format!("?? {number}.md\0")).collect::<String>();
        let (entries, truncated) = parse_status(bytes.as_bytes(), "").unwrap(); assert_eq!(entries.len(), ENTRY_LIMIT); assert!(truncated);
        assert!(parse_status(b"R  new.md\0", "").is_err());
    }
    #[test] fn real_repository_status_diff_and_scope_are_read_only() {
        let repo = repository(); let root = repo.path(); std::fs::create_dir(root.join("docs")).unwrap();
        std::fs::write(root.join("docs/中文.md"), "before\n").unwrap(); std::fs::write(root.join("outside.md"), "secret\n").unwrap();
        git(root, &["add", "."]); git(root, &["commit", "--quiet", "-m", "baseline"]);
        std::fs::write(root.join("docs/中文.md"), "after\n").unwrap(); std::fs::write(root.join("outside.md"), "secret changed\n").unwrap();
        let index = std::fs::read(root.join(".git/index")).unwrap();
        let docs = std::fs::canonicalize(root.join("docs")).unwrap(); let status = inspect_status(&docs).unwrap();
        assert!(status.available); assert_eq!(status.entries.len(), 1); assert_eq!(status.entries[0].path, "中文.md");
        let diff = inspect_diff(&docs, "中文.md").unwrap(); assert!(diff.text.contains("-before")); assert!(diff.text.contains("+after")); assert!(!diff.text.contains("secret"));
        assert!(inspect_diff(&docs, "../outside.md").is_err()); assert_eq!(std::fs::read(root.join(".git/index")).unwrap(), index);
    }
    #[test] fn real_repository_untracked_unborn_and_staged_changes() {
        let repo = repository(); let root = std::fs::canonicalize(repo.path()).unwrap();
        std::fs::write(root.join("new.md"), "new text\n").unwrap();
        let diff = inspect_diff(&root, "new.md").unwrap(); assert!(diff.text.contains("+new text"));
        git(&root, &["add", "new.md"]); assert!(inspect_diff(&root, "new.md").unwrap().text.contains("+new text"));
        std::fs::write(root.join("new.md"), "changed text\n").unwrap(); assert!(inspect_diff(&root, "new.md").unwrap().text.contains("+changed text"));
        std::fs::write(root.join("binary.md"), [0, 1, 2]).unwrap(); assert!(inspect_diff(&root, "binary.md").unwrap().binary);
    }
    #[test] fn real_rename_and_literal_pathspecs_keep_other_documents_out() {
        let repo = repository(); let root = std::fs::canonicalize(repo.path()).unwrap();
        std::fs::write(root.join("旧名.md"), "unchanged\n").unwrap();
        std::fs::write(root.join("[abc].md"), "before literal\n").unwrap();
        std::fs::write(root.join("a.md"), "outside literal\n").unwrap();
        git(&root, &["add", "."]); git(&root, &["commit", "--quiet", "-m", "baseline"]);
        git(&root, &["mv", "旧名.md", "新名.md"]);
        std::fs::write(root.join("[abc].md"), "after literal\n").unwrap();
        std::fs::write(root.join("a.md"), "must not appear\n").unwrap();
        let status = inspect_status(&root).unwrap();
        let renamed = status.entries.iter().find(|entry| entry.path == "新名.md").unwrap();
        assert_eq!(renamed.old_path.as_deref(), Some("旧名.md"));
        let diff = inspect_diff(&root, "[abc].md").unwrap();
        assert!(diff.text.contains("+after literal")); assert!(!diff.text.contains("must not appear"));
    }
    #[test] fn untracked_large_files_report_truncation_and_non_repo_is_explained() {
        let folder = tempfile::tempdir().unwrap(); assert!(!inspect_status(folder.path()).unwrap().available);
        let repo = repository(); std::fs::write(repo.path().join("large.md"), vec![b'x'; DIFF_LIMIT + 10]).unwrap();
        let root = std::fs::canonicalize(repo.path()).unwrap(); assert!(inspect_diff(&root, "large.md").unwrap().truncated);
        let flag = Arc::new(AtomicBool::new(false)); assert_eq!(read_bounded(&b"12345"[..], 3, flag.clone()).unwrap(), b"123"); assert!(flag.load(Ordering::Relaxed));
    }
    #[test] fn command_uses_arguments_and_disables_external_diff() {
        let command = git_command(Path::new("."), &["diff", "--no-ext-diff", "--no-textconv", "--", "--file.md"]);
        let args: Vec<_> = command.get_args().map(|arg| arg.to_string_lossy().to_string()).collect();
        assert!(args.contains(&"--literal-pathspecs".into())); assert!(args.contains(&"core.fsmonitor=false".into())); assert!(args.ends_with(&["--".into(), "--file.md".into()]));
    }
    #[test] fn repository_clean_filters_are_never_executed_by_inspection() {
        let repo = repository(); let root = std::fs::canonicalize(repo.path()).unwrap();
        std::fs::write(root.join("filtered.md"), "before\n").unwrap();
        git(&root, &["add", "."]); git(&root, &["commit", "--quiet", "-m", "baseline"]);
        std::fs::write(root.join(".gitattributes"), "filtered.md filter=marker\n").unwrap();
        std::fs::write(root.join("filter.sh"), "#!/bin/sh\nprintf hit > \"$(dirname \"$0\")/filter-ran\"\ncat\n").unwrap();
        let script = paths::display_path(&root.join("filter.sh")).replace('\\', "/");
        git(&root, &["config", "filter.marker.clean", &format!("sh \"{script}\"")]);
        git(&root, &["config", "filter.marker.required", "true"]);
        std::fs::write(root.join("filtered.md"), "after\n").unwrap();
        // A configured long-running process filter must also be disabled before it starts.
        git(&root, &["config", "filter.marker.process", &format!("sh \"{script}\"")]);
        assert!(inspect_status(&root).unwrap().entries.iter().any(|entry| entry.path == "filtered.md"));
        assert!(inspect_diff(&root, "filtered.md").unwrap().text.contains("+after"));
        assert!(!root.join("filter-ran").exists());
        assert_eq!(filter_overrides(b"filter.marker.clean\0filter.marker.required\0").unwrap(), ["filter.marker.clean=", "filter.marker.process=", "filter.marker.required=false"]);
    }
}

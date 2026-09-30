//! 文件系统操作（StorageProvider 的本地实现核心）。
//!
//! 关键约束：
//! - **原子写入**：先写同目录临时文件并 `sync_all`，再 `rename` 覆盖，避免中断产生半截文件（风险 #2）；
//! - **删除走回收站**：`trash::delete`，不是硬删除（R-06）；
//! - **冲突检测**：`expected_mtime_ms` 与磁盘现状不一致时抛 Conflict，绝不静默覆盖（R-12）；
//! - 所有路径先过 `paths::resolve` 的边界校验（NFR-03）。

use std::fs;
use std::io::{self, Read, Write};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

use super::err::StorageError;
use super::paths::{self, resolve, to_rel};
use super::text::{self, Eol};

/// 文本文件大小上限：超过则明确报错，而不是硬撑到内存爆掉（R-32）
pub const MAX_TEXT_FILE_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    File,
    Directory,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub kind: EntryKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mtime_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub text: String,
    pub eol: Eol,
    pub encoding: String,
    pub mtime_ms: u64,
}

fn mtime_ms(meta: &fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
}

/// 原子写入：临时文件 + 覆盖式 rename。
///
/// 在 Windows 上 `fs::rename` 映射为带替换语义的移动，可以覆盖已存在的目标文件。
pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let parent = path
        .parent()
        .ok_or_else(|| io::Error::new(io::ErrorKind::Other, "无法确定父目录"))?;
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".to_string());
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let temp = parent.join(format!(".{file_name}.tmp-{stamp}"));

    {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        // 先把内容刷到盘上，再替换，断电时要么是旧内容要么是新内容
        file.sync_all()?;
    }

    match fs::rename(&temp, path) {
        Ok(()) => Ok(()),
        Err(error) => {
            let _ = fs::remove_file(&temp);
            Err(error)
        }
    }
}

/// 列出目录的直接子项，目录排在文件之前，同类按名称排序
pub fn list_directory(root: &Path, rel: &str) -> Result<Vec<DirEntry>, StorageError> {
    Ok(list_directory_impl(root, rel, None)?.entries)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryBatch {
    pub entries: Vec<DirEntry>,
    pub truncated: bool,
}

/// Search must bound collection before returning data across IPC.
pub fn list_directory_limited(root: &Path, rel: &str, limit: usize) -> Result<DirectoryBatch, StorageError> {
    if !(1..=1000).contains(&limit) {
        return Err(StorageError::io(rel, "目录搜索上限必须在 1–1000 之间"));
    }
    list_directory_impl(root, rel, Some(limit))
}

fn list_directory_impl(root: &Path, rel: &str, limit: Option<usize>) -> Result<DirectoryBatch, StorageError> {
    let absolute = resolve(root, rel)?;
    let meta = fs::metadata(&absolute).map_err(|_| StorageError::not_found(rel))?;
    if !meta.is_dir() {
        return Err(StorageError::wrong_kind(rel, "directory"));
    }

    let mut entries: Vec<DirEntry> = Vec::new();
    let mut truncated = false;
    for item in fs::read_dir(&absolute).map_err(|e| StorageError::io(rel, e))? {
        let item = item.map_err(|e| StorageError::io(rel, e))?;
        if limit.is_some_and(|limit| entries.len() >= limit) {
            truncated = true;
            break;
        }
        let child_path = item.path();
        let file_type = item.file_type().map_err(|e| StorageError::io(rel, e))?;
        let child_meta = item.metadata().ok();
        let child_rel = to_rel(root, &child_path)?;

        let kind = if file_type.is_dir() {
            EntryKind::Directory
        } else {
            EntryKind::File
        };

        entries.push(DirEntry {
            name: item.file_name().to_string_lossy().to_string(),
            path: child_rel,
            kind,
            size: match kind {
                EntryKind::File => child_meta.as_ref().map(|m| m.len()),
                EntryKind::Directory => None,
            },
            mtime_ms: child_meta.as_ref().and_then(mtime_ms),
        });
    }

    entries.sort_by(|a, b| match (a.kind, b.kind) {
        (EntryKind::Directory, EntryKind::File) => std::cmp::Ordering::Less,
        (EntryKind::File, EntryKind::Directory) => std::cmp::Ordering::Greater,
        _ => a.name.cmp(&b.name),
    });

    Ok(DirectoryBatch { entries, truncated })
}

fn read_file_with_limit(
    root: &Path,
    rel: &str,
    limit: u64,
) -> Result<FileContent, StorageError> {
    let absolute = resolve(root, rel)?;
    let meta = fs::metadata(&absolute).map_err(|_| StorageError::not_found(rel))?;
    if meta.is_dir() {
        return Err(StorageError::wrong_kind(rel, "file"));
    }
    if meta.len() > limit {
        return Err(StorageError::io(
            rel,
            format!("文件过大（{} 字节），超过上限 {} 字节", meta.len(), limit),
        ));
    }

    let mut bytes = Vec::new();
    fs::File::open(&absolute).map_err(|e| StorageError::io(rel, e))?
        .take(limit + 1).read_to_end(&mut bytes).map_err(|e| StorageError::io(rel, e))?;
    if bytes.len() as u64 > limit {
        return Err(StorageError::io(rel, "文件在读取时超过大小上限"));
    }
    let decoded = text::decode(&bytes);

    Ok(FileContent {
        path: paths::normalize_rel_path(rel)?,
        text: decoded.text,
        eol: decoded.eol,
        encoding: decoded.encoding,
        mtime_ms: mtime_ms(&meta).unwrap_or(0),
    })
}

pub fn read_file(root: &Path, rel: &str) -> Result<FileContent, StorageError> {
    read_file_with_limit(root, rel, MAX_TEXT_FILE_BYTES)
}

pub fn read_file_limited(root: &Path, rel: &str, max_bytes: u64) -> Result<FileContent, StorageError> {
    if !(1..=1_048_576).contains(&max_bytes) {
        return Err(StorageError::io(rel, "搜索文件上限必须在 1–1048576 字节之间"));
    }
    read_file_with_limit(root, rel, max_bytes)
}

/// 写入文本文件。`eol` / `encoding` 缺省时沿用磁盘上现有文件的取值。
#[allow(clippy::too_many_arguments)]
pub fn write_file(
    root: &Path,
    rel: &str,
    content: &str,
    eol: Option<Eol>,
    encoding: Option<&str>,
    expected_mtime_ms: Option<u64>,
) -> Result<u64, StorageError> {
    let absolute = resolve(root, rel)?;
    if absolute.is_dir() {
        return Err(StorageError::wrong_kind(rel, "file"));
    }

    let existing_meta = fs::metadata(&absolute).ok();

    if let Some(expected) = expected_mtime_ms {
        match existing_meta.as_ref().and_then(mtime_ms) {
            None => return Err(StorageError::not_found(rel)),
            Some(actual) if actual != expected => return Err(StorageError::conflict(rel)),
            Some(_) => {}
        }
    }

    // 与内存实现保持一致：父目录不存在则失败
    if let Some(parent) = absolute.parent() {
        if !parent.is_dir() {
            return Err(StorageError::not_found(paths::display_path(parent)));
        }
    }

    // 缺省时沿用原文件的编码与行尾风格
    let mut resolved_eol = eol;
    let mut resolved_encoding = encoding.map(|value| value.to_string());
    if (resolved_eol.is_none() || resolved_encoding.is_none()) && existing_meta.is_some() {
        if let Ok(bytes) = fs::read(&absolute) {
            let decoded = text::decode(&bytes);
            if resolved_eol.is_none() {
                resolved_eol = Some(decoded.eol);
            }
            if resolved_encoding.is_none() {
                resolved_encoding = Some(decoded.encoding);
            }
        }
    }
    let resolved_eol = resolved_eol.unwrap_or_else(|| text::detect_eol(content));
    let resolved_encoding = resolved_encoding.unwrap_or_else(|| "utf-8".to_string());

    let bytes = text::encode(content, resolved_eol, &resolved_encoding)?;
    write_atomic(&absolute, &bytes).map_err(|e| StorageError::io(rel, e))?;

    let meta = fs::metadata(&absolute).map_err(|e| StorageError::io(rel, e))?;
    Ok(mtime_ms(&meta).unwrap_or(0))
}

pub fn create_file(root: &Path, rel: &str, content: &str) -> Result<(), StorageError> {
    let normalized = paths::ensure_inside(rel)?;
    if normalized.is_empty() {
        return Err(StorageError::io(rel, "不能把工作区根目录创建为文件"));
    }

    let absolute = resolve(root, rel)?;
    if absolute.exists() {
        return Err(StorageError::already_exists(normalized));
    }
    if let Some(parent) = absolute.parent() {
        if !parent.is_dir() {
            return Err(StorageError::not_found(paths::display_path(parent)));
        }
    }

    let bytes = text::encode(content, text::detect_eol(content), "utf-8")?;
    write_atomic(&absolute, &bytes).map_err(|e| StorageError::io(rel, e))
}

pub fn create_directory(root: &Path, rel: &str) -> Result<(), StorageError> {
    let normalized = paths::ensure_inside(rel)?;
    if normalized.is_empty() {
        return Ok(());
    }

    let absolute = resolve(root, rel)?;
    if absolute.is_file() {
        return Err(StorageError::already_exists(normalized));
    }
    // 幂等：已存在则直接返回
    fs::create_dir_all(&absolute).map_err(|e| StorageError::io(rel, e))
}

pub fn rename(root: &Path, from: &str, to: &str) -> Result<(), StorageError> {
    let from_normalized = paths::ensure_inside(from)?;
    let to_normalized = paths::ensure_inside(to)?;
    if from_normalized.is_empty() {
        return Err(StorageError::io(from, "不能重命名工作区根目录"));
    }
    if to_normalized.is_empty() {
        return Err(StorageError::io(to, "不能把内容移动到工作区根目录"));
    }

    let source = resolve(root, from)?;
    let target = resolve(root, to)?;

    if !source.exists() {
        return Err(StorageError::not_found(from_normalized));
    }
    if target.exists() {
        return Err(StorageError::already_exists(to_normalized));
    }
    if let Some(parent) = target.parent() {
        if !parent.is_dir() {
            return Err(StorageError::not_found(paths::display_path(parent)));
        }
    }

    fs::rename(&source, &target).map_err(|e| StorageError::io(to, e))
}

/// 删除文件或整个目录：**移入系统回收站**，不是硬删除（R-06）
pub fn remove(root: &Path, rel: &str) -> Result<(), StorageError> {
    let normalized = paths::ensure_inside(rel)?;
    if normalized.is_empty() {
        return Err(StorageError::io(rel, "不能删除工作区根目录"));
    }

    let absolute = resolve(root, rel)?;
    if !absolute.exists() {
        return Err(StorageError::not_found(normalized));
    }

    trash::delete(&absolute).map_err(|e| StorageError::io(rel, format!("移入回收站失败：{e}")))
}

pub fn exists(root: &Path, rel: &str) -> Result<bool, StorageError> {
    let normalized = paths::ensure_inside(rel)?;
    if normalized.is_empty() {
        return Ok(root.is_dir());
    }
    Ok(resolve(root, rel)?.exists())
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;
    use crate::storage::err::StorageErrorKind;
    use std::path::PathBuf;
    use tempfile::TempDir;

    /// 建一个临时工作区；返回 (TempDir 守卫, 已 canonicalize 的根路径)
    fn workspace() -> (TempDir, PathBuf) {
        let dir = TempDir::new().expect("创建临时目录");
        let root = fs::canonicalize(dir.path()).expect("规范化临时目录");
        (dir, root)
    }

    #[test]
    fn 写入后能读回且内容一致() {
        let (_guard, root) = workspace();
        let mtime = write_file(&root, "a.md", "# 标题\n", None, None, None).unwrap();
        assert!(mtime > 0);

        let content = read_file(&root, "a.md").unwrap();
        assert_eq!(content.text, "# 标题\n");
        assert_eq!(content.eol, Eol::Lf);
        assert_eq!(content.encoding, "utf-8");
        assert_eq!(content.path, "a.md");
    }

    #[test]
    fn 原子写入不留下临时文件() {
        let (_guard, root) = workspace();
        write_file(&root, "a.md", "内容", None, None, None).unwrap();

        let leftovers: Vec<String> = fs::read_dir(&root)
            .unwrap()
            .filter_map(|item| item.ok())
            .map(|item| item.file_name().to_string_lossy().to_string())
            .filter(|name| name.contains(".tmp-"))
            .collect();

        assert!(leftovers.is_empty(), "残留临时文件：{leftovers:?}");
    }

    #[test]
    fn 父目录不存在时写入失败() {
        let (_guard, root) = workspace();
        let err = write_file(&root, "nope/a.md", "x", None, None, None).unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::NotFound);
    }

    #[test]
    fn 保留原文件的_crlf_行尾() {
        let (_guard, root) = workspace();
        fs::write(root.join("a.md"), b"x\r\n").unwrap();

        write_file(&root, "a.md", "y\nz\n", None, None, None).unwrap();

        let raw = fs::read(root.join("a.md")).unwrap();
        assert_eq!(raw, b"y\r\nz\r\n", "写回时必须还原 CRLF");
    }

    #[test]
    fn 保留原文件的_gbk_编码() {
        let (_guard, root) = workspace();
        let (gbk_bytes, _, _) = encoding_rs::GBK.encode("中文测试");
        fs::write(root.join("a.md"), &gbk_bytes).unwrap();

        // 读取时应探测到 gbk
        let content = read_file(&root, "a.md").unwrap();
        assert_eq!(content.encoding, "gbk");
        assert_eq!(content.text, "中文测试");

        // 缺省写回时应仍以 gbk 落盘
        write_file(&root, "a.md", "中文测试", None, None, None).unwrap();
        assert_eq!(fs::read(root.join("a.md")).unwrap(), gbk_bytes.to_vec());
    }

    #[test]
    fn gbk_文件写入无法表示的字符时报错且不破坏原文件() {
        let (_guard, root) = workspace();
        let (gbk_bytes, _, _) = encoding_rs::GBK.encode("中文");
        fs::write(root.join("a.md"), &gbk_bytes).unwrap();

        let err = write_file(&root, "a.md", "中文 🚀", None, None, None).unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::Io);
        assert_eq!(
            fs::read(root.join("a.md")).unwrap(),
            gbk_bytes.to_vec(),
            "报错时原文件必须原封不动"
        );
    }

    #[test]
    fn 冲突检测_外部改动后拒绝覆盖() {
        let (_guard, root) = workspace();
        let first = write_file(&root, "a.md", "初版", None, None, None).unwrap();

        // 模拟外部程序改了同一个文件
        std::thread::sleep(std::time::Duration::from_millis(20));
        fs::write(root.join("a.md"), "外部改动").unwrap();

        let err = write_file(&root, "a.md", "我的版本", None, None, Some(first)).unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::Conflict);
        assert_eq!(fs::read_to_string(root.join("a.md")).unwrap(), "外部改动");
    }

    #[test]
    fn 冲突检测_mtime_一致时允许写入() {
        let (_guard, root) = workspace();
        let mtime = write_file(&root, "a.md", "初版", None, None, None).unwrap();
        write_file(&root, "a.md", "改过", None, None, Some(mtime)).unwrap();
        assert_eq!(fs::read_to_string(root.join("a.md")).unwrap(), "改过");
    }

    #[test]
    fn 冲突检测_带期望时间戳但文件不存在时报_NotFound() {
        let (_guard, root) = workspace();
        let err = write_file(&root, "a.md", "x", None, None, Some(123)).unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::NotFound);
    }

    #[test]
    fn 读文件_超过上限时报错() {
        let (_guard, root) = workspace();
        fs::write(root.join("big.md"), vec![b'a'; 4096]).unwrap();
        let err = read_file_with_limit(&root, "big.md", 1024).unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::Io);
        assert!(err.message.contains("文件过大"), "实际：{}", err.message);
    }

    #[test]
    fn 读文件_对目录报类型不符() {
        let (_guard, root) = workspace();
        fs::create_dir(root.join("docs")).unwrap();
        let err = read_file(&root, "docs").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::WrongKind);
    }

    #[test]
    fn 列目录_只返回直接子项且目录在前() {
        let (_guard, root) = workspace();
        fs::create_dir_all(root.join("docs/sub")).unwrap();
        fs::write(root.join("docs/a.md"), b"A").unwrap();
        fs::write(root.join("docs/sub/b.md"), b"B").unwrap();
        fs::write(root.join("README.md"), b"R").unwrap();

        let entries = list_directory(&root, "").unwrap();
        let pairs: Vec<(String, EntryKind)> = entries
            .into_iter()
            .map(|entry| (entry.name, entry.kind))
            .collect();
        assert_eq!(
            pairs,
            vec![
                ("docs".to_string(), EntryKind::Directory),
                ("README.md".to_string(), EntryKind::File),
            ]
        );

        let docs = list_directory(&root, "docs").unwrap();
        let names: Vec<String> = docs.into_iter().map(|entry| entry.name).collect();
        assert_eq!(names, vec!["sub".to_string(), "a.md".to_string()]);
    }

    #[test]
    fn 列目录_不存在的路径报_NotFound() {
        let (_guard, root) = workspace();
        let err = list_directory(&root, "nope").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::NotFound);
    }

    #[test]
    fn 新建文件_已存在时报错() {
        let (_guard, root) = workspace();
        create_file(&root, "a.md", "").unwrap();
        let err = create_file(&root, "a.md", "").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::AlreadyExists);
    }

    #[test]
    fn 新建文件_不会自动补父目录() {
        let (_guard, root) = workspace();
        let err = create_file(&root, "nope/x.md", "").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::NotFound);
    }

    #[test]
    fn 新建目录_幂等且能一次补多级() {
        let (_guard, root) = workspace();
        create_directory(&root, "a/b/c").unwrap();
        assert!(root.join("a/b/c").is_dir());
        // 第二次不应报错
        create_directory(&root, "a/b/c").unwrap();
    }

    #[test]
    fn 重命名_文件与整棵子树() {
        let (_guard, root) = workspace();
        fs::create_dir_all(root.join("docs/sub")).unwrap();
        fs::write(root.join("docs/a.md"), b"A").unwrap();
        fs::write(root.join("docs/sub/b.md"), b"B").unwrap();

        rename(&root, "docs/a.md", "docs/renamed.md").unwrap();
        assert!(!root.join("docs/a.md").exists());
        assert_eq!(fs::read(root.join("docs/renamed.md")).unwrap(), b"A");

        rename(&root, "docs", "handbook").unwrap();
        assert!(!root.join("docs").exists());
        // 注意：此时 a.md 已在上面被重命名为 renamed.md，整棵子树随之搬到 handbook
        assert_eq!(fs::read(root.join("handbook/renamed.md")).unwrap(), b"A");
        assert_eq!(fs::read(root.join("handbook/sub/b.md")).unwrap(), b"B");
    }

    #[test]
    fn 重命名_目标已存在时报错() {
        let (_guard, root) = workspace();
        fs::write(root.join("a.md"), b"A").unwrap();
        fs::write(root.join("b.md"), b"B").unwrap();
        let err = rename(&root, "a.md", "b.md").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::AlreadyExists);
    }

    #[test]
    fn 重命名_源不存在时报_NotFound() {
        let (_guard, root) = workspace();
        let err = rename(&root, "nope.md", "x.md").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::NotFound);
    }

    #[test]
    fn 删除_走回收站且文件消失() {
        // 注意：本用例会把一个临时文件送入系统回收站，这是刻意的——它验证的正是 R-06
        let (_guard, root) = workspace();
        fs::write(root.join("a.md"), b"A").unwrap();

        remove(&root, "a.md").unwrap();
        assert!(!root.join("a.md").exists());
    }

    #[test]
    fn 删除_拒绝工作区根目录() {
        let (_guard, root) = workspace();
        let err = remove(&root, "").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::Io);
    }

    #[test]
    fn 删除_不存在的路径报_NotFound() {
        let (_guard, root) = workspace();
        let err = remove(&root, "nope.md").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::NotFound);
    }

    #[test]
    fn 路径逃逸一律拒绝() {
        let (_guard, root) = workspace();
        for bad in ["C:\\Windows\\win.ini", "/etc/passwd", "../outside.md", "..", "a/../../b"] {
            let err = read_file(&root, bad).unwrap_err();
            assert_eq!(
                err.kind,
                StorageErrorKind::OutsideWorkspace,
                "输入 {bad} 应被拒绝"
            );
        }
    }

    #[test]
    fn exists_区分文件目录与不存在() {
        let (_guard, root) = workspace();
        fs::create_dir(root.join("docs")).unwrap();
        fs::write(root.join("a.md"), b"A").unwrap();
        assert!(exists(&root, "a.md").unwrap());
        assert!(exists(&root, "docs").unwrap());
        assert!(exists(&root, "").unwrap());
        assert!(!exists(&root, "nope").unwrap());
    }

    #[test]
    fn 搜索目录在收集时限制条目并报告截断() {
        let (_guard, root) = workspace();
        for index in 0..1005 { fs::write(root.join(format!("{index}.md")), b"test").unwrap(); }
        let batch = list_directory_limited(&root, "", 1000).unwrap();
        assert_eq!(batch.entries.len(), 1000);
        assert!(batch.truncated);
        assert_eq!(list_directory(&root, "").unwrap().len(), 1005);
        assert!(list_directory_limited(&root, "", 0).is_err());
        assert!(list_directory_limited(&root, "", 1001).is_err());
    }

    #[test]
    fn 搜索读取限制大小并保留文本编码和行尾契约() {
        let (_guard, root) = workspace();
        fs::write(root.join("a.md"), b"hello\r\nworld").unwrap();
        assert!(read_file_limited(&root, "a.md", 5).is_err());
        let file = read_file_limited(&root, "a.md", 12).unwrap();
        assert_eq!(file.text, "hello\nworld");
        assert_eq!(file.eol, Eol::Crlf);
        assert!(read_file_limited(&root, "a.md", 0).is_err());
        assert!(read_file_limited(&root, "a.md", 1_048_577).is_err());
        assert!(list_directory_limited(&root, "../outside", 1).is_err());
        assert!(read_file_limited(&root, "../outside.md", 10).is_err());
    }

    #[test]
    fn 搜索读取按原始编码字节限制而不按_utf8_解码后限制() {
        let (_guard, root) = workspace();
        let (bytes, _, _) = encoding_rs::GBK.encode("中文");
        fs::write(root.join("gbk.md"), &bytes).unwrap();
        assert_eq!(bytes.len(), 4);
        let file = read_file_limited(&root, "gbk.md", 4).unwrap();
        assert_eq!(file.encoding, "gbk");
        assert_eq!(file.text.as_bytes().len(), 6);
        let utf16 = text::encode("中文中文", Eol::Lf, "utf-16le").unwrap();
        fs::write(root.join("utf16.md"), &utf16).unwrap();
        assert!(utf16.len() < "中文中文".len());
        let file = read_file_limited(&root, "utf16.md", utf16.len() as u64).unwrap();
        assert_eq!(file.encoding, "utf-16le");
        assert_eq!(file.text, "中文中文");
    }
}

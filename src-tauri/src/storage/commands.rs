//! Tauri command 层：把 StorageProvider 暴露给前端，并维护当前工作区与监听器状态。

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use super::err::StorageError;
use super::fsops::{self, DirEntry, FileContent};
use super::paths;
use super::text::Eol;

/// 前端监听的变更事件名（R-12 外部改动检测）
pub const CHANGE_EVENT: &str = "storage://change";

/// 当前工作区（保存 canonicalize 过的绝对路径，作为所有路径校验的基准）
#[derive(Default)]
pub struct WorkspaceState(Mutex<Option<PathBuf>>);

impl WorkspaceState {
    pub fn root(&self) -> Result<PathBuf, StorageError> {
        self.0
            .lock()
            .expect("工作区状态锁中毒")
            .clone()
            .ok_or_else(|| StorageError::io("", "尚未打开工作区"))
    }
}

/// 文件监听器句柄；置空即停止监听（Drop 会注销）
#[derive(Default)]
pub struct WatcherState(Mutex<Option<RecommendedWatcher>>);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    /// 展示用路径（已去掉 Windows canonicalize 产生的 `\\?\` 前缀）
    pub root: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalPathTarget {
    /// 作为工作区打开的 canonical 绝对路径
    pub root: String,
    /// 文件相对工作区根的路径；目录目标为 None
    pub file_path: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ChangeKind {
    Created,
    Modified,
    Deleted,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    pub kind: ChangeKind,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WriteResult {
    pub mtime_ms: u64,
}

#[tauri::command]
pub fn open_workspace(
    state: State<'_, WorkspaceState>,
    watcher: State<'_, WatcherState>,
    root: String,
) -> Result<WorkspaceInfo, StorageError> {
    let canonical = std::fs::canonicalize(PathBuf::from(&root))
        .map_err(|e| StorageError::io(&root, format!("无法打开目录：{e}")))?;

    if !canonical.is_dir() {
        return Err(StorageError::wrong_kind(&root, "directory"));
    }

    // 换工作区时先停掉旧监听，避免监听器指向旧目录
    stop_watcher(&watcher);

    let name = canonical
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| root.clone());

    *state.0.lock().expect("工作区状态锁中毒") = Some(canonical.clone());

    Ok(WorkspaceInfo {
        root: paths::display_path(&canonical),
        name,
    })
}

/// 解析拖入或从第二实例传入的路径，不切换当前工作区。
#[tauri::command]
pub fn inspect_external_path(
    state: State<'_, WorkspaceState>,
    path: String,
) -> Result<ExternalPathTarget, StorageError> {
    let active_root = state.0.lock().expect("工作区状态锁中毒").clone();
    resolve_external_path(Path::new(&path), active_root.as_deref())
}

fn resolve_external_path(
    path: &Path,
    active_root: Option<&Path>,
) -> Result<ExternalPathTarget, StorageError> {
    let canonical = std::fs::canonicalize(path).map_err(|error| {
        StorageError::io(path.display().to_string(), format!("无法打开路径：{error}"))
    })?;
    let metadata = std::fs::metadata(&canonical)
        .map_err(|error| StorageError::io(path.display().to_string(), error))?;

    if metadata.is_dir() {
        return Ok(ExternalPathTarget {
            root: paths::display_path(&canonical),
            file_path: None,
        });
    }

    if !metadata.is_file() {
        return Err(StorageError::wrong_kind(
            path.display().to_string(),
            "文件或目录",
        ));
    }

    let root = active_root
        .filter(|root| canonical.starts_with(root))
        .map(Path::to_path_buf)
        .or_else(|| canonical.parent().map(Path::to_path_buf))
        .ok_or_else(|| StorageError::wrong_kind(path.display().to_string(), "文件或目录"))?;

    let file_path = paths::to_rel(&root, &canonical)?;
    Ok(ExternalPathTarget {
        root: paths::display_path(&root),
        file_path: Some(file_path),
    })
}

#[tauri::command]
pub fn list_directory(
    state: State<'_, WorkspaceState>,
    path: String,
) -> Result<Vec<DirEntry>, StorageError> {
    fsops::list_directory(&state.root()?, &path)
}

#[tauri::command]
pub fn read_file(
    state: State<'_, WorkspaceState>,
    path: String,
) -> Result<FileContent, StorageError> {
    fsops::read_file(&state.root()?, &path)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn write_file(
    state: State<'_, WorkspaceState>,
    path: String,
    text: String,
    eol: Option<String>,
    encoding: Option<String>,
    expected_mtime_ms: Option<u64>,
) -> Result<WriteResult, StorageError> {
    let resolved_eol = match eol.as_deref() {
        Some("crlf") => Some(Eol::Crlf),
        Some("lf") => Some(Eol::Lf),
        Some(other) => {
            return Err(StorageError::io(
                &path,
                format!("未知的行尾风格：{other}（只接受 lf / crlf）"),
            ))
        }
        None => None,
    };

    let mtime_ms = fsops::write_file(
        &state.root()?,
        &path,
        &text,
        resolved_eol,
        encoding.as_deref(),
        expected_mtime_ms,
    )?;

    Ok(WriteResult { mtime_ms })
}

#[tauri::command]
pub fn create_file(
    state: State<'_, WorkspaceState>,
    path: String,
    text: Option<String>,
) -> Result<(), StorageError> {
    fsops::create_file(&state.root()?, &path, &text.unwrap_or_default())
}

#[tauri::command]
pub fn create_directory(
    state: State<'_, WorkspaceState>,
    path: String,
) -> Result<(), StorageError> {
    fsops::create_directory(&state.root()?, &path)
}

#[tauri::command]
pub fn rename(
    state: State<'_, WorkspaceState>,
    from: String,
    to: String,
) -> Result<(), StorageError> {
    fsops::rename(&state.root()?, &from, &to)
}

#[tauri::command]
pub fn remove(state: State<'_, WorkspaceState>, path: String) -> Result<(), StorageError> {
    fsops::remove(&state.root()?, &path)
}

#[tauri::command]
pub fn exists(state: State<'_, WorkspaceState>, path: String) -> Result<bool, StorageError> {
    fsops::exists(&state.root()?, &path)
}

/// 开始监听当前工作区（递归），变更通过 `storage://change` 事件推给前端。
/// 前端只需订阅一次，再按路径前缀自行过滤具体的 watch 范围。
#[tauri::command]
pub fn watch_workspace(
    app: AppHandle,
    state: State<'_, WorkspaceState>,
    watcher: State<'_, WatcherState>,
) -> Result<(), StorageError> {
    let root = state.root()?;

    {
        let guard = watcher.0.lock().expect("监听器锁中毒");
        if guard.is_some() {
            return Ok(());
        }
    }

    let root_for_callback = root.clone();
    let mut handle = notify::recommended_watcher(move |result: Result<Event, notify::Error>| {
        let event = match result {
            Ok(event) => event,
            Err(_) => return,
        };
        let kind = match map_change_kind(&event.kind) {
            Some(kind) => kind,
            None => return,
        };

        for path in event.paths {
            if is_internal_temp_artifact(&path) {
                continue;
            }
            let relative = match paths::to_rel(&root_for_callback, &path) {
                Ok(value) => value,
                Err(_) => continue,
            };
            if relative.is_empty() {
                continue;
            }
            let _ = app.emit(
                CHANGE_EVENT,
                FileChange {
                    path: relative,
                    kind,
                },
            );
        }
    })
    .map_err(|e| StorageError::io("", format!("无法创建文件监听器：{e}")))?;

    handle
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| StorageError::io("", format!("无法监听工作区：{e}")))?;

    *watcher.0.lock().expect("监听器锁中毒") = Some(handle);
    Ok(())
}

#[tauri::command]
pub fn unwatch_workspace(watcher: State<'_, WatcherState>) -> Result<(), StorageError> {
    stop_watcher(&watcher);
    Ok(())
}

fn stop_watcher(watcher: &State<'_, WatcherState>) {
    if let Ok(mut guard) = watcher.0.lock() {
        *guard = None;
    }
}

#[cfg(test)]
mod external_path_tests {
    use super::*;

    #[test]
    fn 目录解析为工作区根() {
        let temporary = tempfile::tempdir().unwrap();
        let directory = temporary.path().join("notes");
        std::fs::create_dir(&directory).unwrap();

        let target = resolve_external_path(&directory, None).unwrap();

        assert_eq!(
            target.root,
            paths::display_path(&std::fs::canonicalize(directory).unwrap())
        );
        assert_eq!(target.file_path, None);
    }

    #[test]
    fn 当前工作区内的文件保留现有工作区根() {
        let temporary = tempfile::tempdir().unwrap();
        let workspace = temporary.path().join("workspace");
        let docs = workspace.join("docs");
        std::fs::create_dir_all(&docs).unwrap();
        let file = docs.join("guide.md");
        std::fs::write(&file, "# Guide").unwrap();
        let canonical_workspace = std::fs::canonicalize(workspace).unwrap();

        let target = resolve_external_path(&file, Some(&canonical_workspace)).unwrap();

        assert_eq!(target.root, paths::display_path(&canonical_workspace));
        assert_eq!(target.file_path.as_deref(), Some("docs/guide.md"));
    }

    #[test]
    fn 工作区外文件使用所在目录作为根() {
        let temporary = tempfile::tempdir().unwrap();
        let directory = temporary.path().join("notes");
        std::fs::create_dir(&directory).unwrap();
        let file = directory.join("draft.md");
        std::fs::write(&file, "# Draft").unwrap();

        let target = resolve_external_path(&file, None).unwrap();

        assert_eq!(
            target.root,
            paths::display_path(&std::fs::canonicalize(directory).unwrap())
        );
        assert_eq!(target.file_path.as_deref(), Some("draft.md"));
    }

    #[test]
    fn 不存在的拖入路径返回可读错误() {
        let temporary = tempfile::tempdir().unwrap();
        let missing = temporary.path().join("missing.md");

        let error = resolve_external_path(&missing, None).unwrap_err();

        assert!(error.message.contains("无法打开路径"));
    }
}

fn map_change_kind(kind: &EventKind) -> Option<ChangeKind> {
    match kind {
        EventKind::Create(_) => Some(ChangeKind::Created),
        EventKind::Modify(_) => Some(ChangeKind::Modified),
        EventKind::Remove(_) => Some(ChangeKind::Deleted),
        // 访问类事件与业务无关，忽略
        _ => None,
    }
}

/// 过滤掉原子写入产生的内部临时文件（`.<文件名>.tmp-<时间戳>`），
/// 否则每次保存都会让前端收到一条无意义的“新增文件”通知。
fn is_internal_temp_artifact(path: &Path) -> bool {
    match path.file_name() {
        Some(name) => {
            let name = name.to_string_lossy();
            name.starts_with('.') && name.contains(".tmp-")
        }
        None => false,
    }
}

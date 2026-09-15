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
pub fn create_directory(state: State<'_, WorkspaceState>, path: String) -> Result<(), StorageError> {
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
            let _ = app.emit(CHANGE_EVENT, FileChange { path: relative, kind });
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

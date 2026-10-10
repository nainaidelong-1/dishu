//! Export destinations are authorized by native UI, never by a renderer path.
use std::{collections::{HashMap, HashSet}, fs::{self, File, OpenOptions}, io::{Read, Write}, path::{Path, PathBuf}, sync::{Arc, Mutex}, time::{Duration, Instant, SystemTime}};
use serde::{Deserialize, Serialize};
use tauri::{Emitter, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogResult};
use crate::{assets, storage::{commands::WorkspaceState, paths}};

pub const MAX_HTML_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const GRANT_TTL: Duration = Duration::from_secs(120);
const PDF_TIMEOUT: Duration = Duration::from_secs(60);
pub const PDF_SETTLED_EVENT: &str = "export://pdf-settled";
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExportFormat { Html, Pdf, Png, Docx, Md }
impl ExportFormat { fn extension(self) -> &'static str { match self { Self::Html => "html", Self::Pdf => "pdf", Self::Png => "png", Self::Docx => "docx", Self::Md => "md" } } }
#[derive(Debug, Clone, PartialEq, Eq)]
struct Identity { id: (u64, u64), length: u64, modified: SystemTime }
fn identity(path: &Path) -> Result<Identity, String> {
    let metadata = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if metadata.file_type().is_symlink() { return Err("导出目标不能是符号链接".into()); }
    #[cfg(windows)]
    let id = {
        use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
        use windows_sys::Win32::Storage::FileSystem::{GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_FLAG_BACKUP_SEMANTICS};
        let file = OpenOptions::new().read(true).custom_flags(FILE_FLAG_BACKUP_SEMANTICS).open(path).map_err(|e| e.to_string())?;
        let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
        if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 { return Err(std::io::Error::last_os_error().to_string()); }
        (info.dwVolumeSerialNumber as u64, ((info.nFileIndexHigh as u64) << 32) | info.nFileIndexLow as u64)
    };
    #[cfg(unix)]
    let id = { use std::os::unix::fs::MetadataExt; (metadata.dev(), metadata.ino()) };
    #[cfg(not(any(windows, unix)))]
    let id = (0, 0);
    Ok(Identity { id, length: metadata.len(), modified: metadata.modified().map_err(|e| e.to_string())? })
}
fn existing_identity(path: &Path) -> Result<Option<Identity>, String> {
    match fs::symlink_metadata(path) { Ok(meta) => {
        if !meta.is_file() { return Err("目标必须是普通文件".into()); }
        identity(path).map(Some)
    }, Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None), Err(e) => Err(e.to_string()) }
}
#[derive(Debug, Clone)]
struct Destination { path: PathBuf, parent: PathBuf, parent_id: (u64, u64), before: Option<Identity> }
impl Destination {
    fn inspect(selected: &Path, format: ExportFormat, source: Option<&Path>) -> Result<Self, String> {
        if !selected.is_absolute() || selected.extension().and_then(|v| v.to_str()).map(|v| v.to_ascii_lowercase()).as_deref() != Some(format.extension()) { return Err(format!("请选择 .{} 文件", format.extension())); }
        let parent = fs::canonicalize(selected.parent().ok_or("目标没有父目录")?).map_err(|e| e.to_string())?;
        if !parent.is_dir() { return Err("目标父目录不可用".into()); }
        let path = parent.join(selected.file_name().ok_or("目标文件名无效")?);
        let before = existing_identity(&path)?;
        if let Some(source) = source {
            if let Ok(real_source) = fs::canonicalize(source) {
                if fs::canonicalize(&path).ok().as_ref() == Some(&real_source) || before.as_ref().zip(identity(&real_source).ok().as_ref()).is_some_and(|(a,b)| a.id == b.id) { return Err("不能覆盖正在导出的源文件".into()); }
            }
        }
        Ok(Self { parent_id: identity(&parent)?.id, path, parent, before })
    }
    fn revalidate(&self) -> Result<(), String> {
        if fs::canonicalize(&self.parent).map_err(|e| e.to_string())? != self.parent || identity(&self.parent)?.id != self.parent_id || existing_identity(&self.path)? != self.before { return Err("导出目标在确认后已变化，请重新导出".into()); }
        Ok(())
    }
}
struct Grant { owner: String, format: ExportFormat, expires: Instant, destination: Destination }
#[derive(Default)]
struct ExportInner { grants: HashMap<String, Grant>, printing: HashSet<String> }
#[derive(Default, Clone)]
pub struct ExportState(Arc<Mutex<ExportInner>>);
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedExport { grant: String, name: String }
fn token() -> Result<String, String> { let mut bytes = [0u8; 32]; getrandom::fill(&mut bytes).map_err(|e| e.to_string())?; Ok(bytes.iter().map(|v| format!("{v:02x}")).collect()) }
impl ExportState {
    fn issue(&self, owner: &str, format: ExportFormat, destination: Destination) -> Result<PreparedExport, String> {
        destination.revalidate()?;
        let mut inner = self.0.lock().map_err(|_| "导出状态不可用")?;
        inner.grants.retain(|_, g| g.expires > Instant::now());
        if inner.grants.len() >= 32 { return Err("待处理的导出过多，请稍后重试".into()); }
        let name = destination.path.file_name().unwrap().to_string_lossy().into_owned();
        let grant = token()?;
        inner.grants.insert(grant.clone(), Grant { owner: owner.into(), format, expires: Instant::now() + GRANT_TTL, destination });
        Ok(PreparedExport { grant, name })
    }
    fn consume(&self, owner: &str, format: ExportFormat, grant: &str) -> Result<Destination, String> {
        let mut inner = self.0.lock().map_err(|_| "导出状态不可用")?;
        let entry = inner.grants.get(grant).ok_or("导出授权不存在或已经使用")?;
        if entry.owner != owner || entry.format != format { return Err("导出授权不属于此窗口或格式".into()); }
        if entry.expires <= Instant::now() { inner.grants.remove(grant); return Err("导出授权已过期，请重试".into()); }
        if format == ExportFormat::Pdf && inner.printing.contains(owner) { return Err("此窗口的 PDF 导出尚未完成".into()); }
        let destination = inner.grants.remove(grant).unwrap().destination;
        destination.revalidate()?;
        if format == ExportFormat::Pdf { inner.printing.insert(owner.into()); }
        Ok(destination)
    }
    fn finish_print(&self, owner: &str) { if let Ok(mut inner) = self.0.lock() { inner.printing.remove(owner); } }
}
fn accepted_overwrite(result: MessageDialogResult) -> bool { matches!(result, MessageDialogResult::Yes) }
#[tauri::command]
pub async fn prepare_export_destination(window: WebviewWindow, state: State<'_, ExportState>, workspace: State<'_, WorkspaceState>, format: ExportFormat, suggested_name: String, root: String, source_path: String) -> Result<Option<PreparedExport>, String> {
    let source = paths::resolve(&workspace.root(&root).map_err(|e| e.to_string())?, &source_path).map_err(|e| e.to_string())?;
    let name = Path::new(&suggested_name).file_name().and_then(|v| v.to_str()).filter(|v| v.len() <= 200).unwrap_or("document");
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    window.dialog().file().set_parent(&window).set_title("导出当前文档").set_file_name(name).add_filter(format.extension().to_uppercase(), &[format.extension()]).save_file(move |path| { let _ = tx.try_send(path); });
    let Some(selected) = rx.recv().await.flatten() else { return Ok(None); };
    let destination = Destination::inspect(&selected.into_path().map_err(|e| e.to_string())?, format, Some(&source))?;
    if destination.before.is_some() {
        let (tx, mut rx) = tauri::async_runtime::channel(1);
        window.dialog().message("目标文件已存在。是否用当前文档的导出结果覆盖它？").title("确认覆盖导出文件").parent(&window).buttons(MessageDialogButtons::YesNo).show_with_result(move |result| { let _ = tx.try_send(result); });
        if !rx.recv().await.is_some_and(accepted_overwrite) { return Ok(None); }
    }
    Ok(Some(state.issue(window.label(), format, destination)?))
}
struct TempOutput { path: PathBuf }
impl TempOutput {
    fn create(destination: &Destination, format: ExportFormat) -> Result<(Self, File), String> {
        destination.revalidate()?;
        let path = destination.parent.join(format!(".mdreader-export-{}.{}", token()?, format.extension()));
        let file = OpenOptions::new().write(true).create_new(true).open(&path).map_err(|e| e.to_string())?;
        Ok((Self { path }, file))
    }
    fn commit(&self, destination: &Destination) -> Result<(), String> { destination.revalidate()?; fs::rename(&self.path, &destination.path).map_err(|e| e.to_string()) }
}
impl Drop for TempOutput { fn drop(&mut self) { let _ = fs::remove_file(&self.path); } }
fn write_html(state: &ExportState, owner: &str, grant: &str, html: &str) -> Result<(), String> {
    if html.len() > MAX_HTML_BYTES || !html.trim_start().get(..15).is_some_and(|prefix| prefix.eq_ignore_ascii_case("<!doctype html>")) { return Err("HTML 导出内容无效或超过 64 MiB".into()); }
    let destination = state.consume(owner, ExportFormat::Html, grant)?;
    let (temp, mut file) = TempOutput::create(&destination, ExportFormat::Html)?;
    file.write_all(html.as_bytes()).and_then(|_| file.sync_all()).map_err(|e| e.to_string())?; drop(file);
    temp.commit(&destination)
}
#[tauri::command]
pub async fn write_export_html(window: WebviewWindow, state: State<'_, ExportState>, grant: String, html: String) -> Result<(), String> { write_html(&state, window.label(), &grant, &html) }
fn write_png(state: &ExportState, owner: &str, grant: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.len() < 45 || bytes.len() > MAX_HTML_BYTES || !bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR") || !bytes.ends_with(b"\0\0\0\0IEND\xaeB`\x82") { return Err("PNG 内容无效或超过 64 MiB".into()); }
    let width = u32::from_be_bytes(bytes[16..20].try_into().unwrap()) as u64;
    let height = u32::from_be_bytes(bytes[20..24].try_into().unwrap()) as u64;
    if width == 0 || height == 0 || width > 8192 || height > 32767 || width * height > 32_000_000 { return Err("PNG 尺寸超过上限".into()); }
    let destination = state.consume(owner, ExportFormat::Png, grant)?;
    let (temp, mut file) = TempOutput::create(&destination, ExportFormat::Png)?;
    file.write_all(bytes).and_then(|_| file.sync_all()).map_err(|e| e.to_string())?; drop(file);
    temp.commit(&destination)
}
#[tauri::command]
pub async fn write_export_png(window: WebviewWindow, state: State<'_, ExportState>, grant: String, bytes: Vec<u8>) -> Result<(), String> { write_png(&state, window.label(), &grant, &bytes) }
fn write_docx(state: &ExportState, owner: &str, grant: &str, bytes: &[u8]) -> Result<(), String> {
    let has_entry = |name: &[u8]| bytes.windows(name.len()).any(|window| window == name);
    if bytes.len() < 64 || bytes.len() > MAX_HTML_BYTES || !bytes.starts_with(b"PK\x03\x04") || !has_entry(b"[Content_Types].xml") || !has_entry(b"word/document.xml") {
        return Err("Word 文档无效或超过 64 MiB".into());
    }
    let destination = state.consume(owner, ExportFormat::Docx, grant)?;
    let (temp, mut file) = TempOutput::create(&destination, ExportFormat::Docx)?;
    file.write_all(bytes).and_then(|_| file.sync_all()).map_err(|e| e.to_string())?; drop(file);
    temp.commit(&destination)
}
#[tauri::command]
pub async fn write_export_docx(window: WebviewWindow, state: State<'_, ExportState>, grant: String, bytes: Vec<u8>) -> Result<(), String> { write_docx(&state, window.label(), &grant, &bytes) }
#[tauri::command]
pub async fn save_recovered_document(window: WebviewWindow, text: String, name: String) -> Result<bool, String> {
    if text.len() > 20 * 1024 * 1024 { return Err("恢复副本超过 20 MiB".into()); }
    let name = Path::new(&name).file_name().and_then(|v| v.to_str()).filter(|v| v.len() <= 200).unwrap_or("恢复副本.md");
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    window.dialog().file().set_parent(&window).set_title("另存草稿副本（UTF-8）").set_file_name(name).add_filter("Markdown", &["md"]).save_file(move |path| { let _ = tx.try_send(path); });
    let Some(selected) = rx.recv().await.flatten() else { return Ok(false); };
    let destination = Destination::inspect(&selected.into_path().map_err(|e| e.to_string())?, ExportFormat::Md, None)?;
    if destination.before.is_some() {
        let (tx, mut rx) = tauri::async_runtime::channel(1);
        window.dialog().message("目标文件已存在，是否用恢复副本覆盖？").parent(&window).buttons(MessageDialogButtons::YesNo).show_with_result(move |result| { let _ = tx.try_send(result); });
        if !rx.recv().await.is_some_and(accepted_overwrite) { return Ok(false); }
    }
    let (temp, mut file) = TempOutput::create(&destination, ExportFormat::Md)?;
    file.write_all(text.as_bytes()).and_then(|_| file.sync_all()).map_err(|e| e.to_string())?; drop(file);
    temp.commit(&destination)?; Ok(true)
}
#[derive(Debug, Serialize)]
pub struct ExportAsset { bytes: Vec<u8>, mime: &'static str }
fn read_asset(root: &Path, rel: &str) -> Result<ExportAsset, String> {
    let path = paths::resolve(root, rel).map_err(|e| e.to_string())?;
    let mime = assets::content_type_for(rel).ok_or("导出仅支持工作区内的图片文件")?;
    let file = File::open(&path).map_err(|e| format!("图片无法读取（{rel}）：{e}"))?;
    let mut bytes = Vec::new(); file.take(MAX_IMAGE_BYTES + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_IMAGE_BYTES { return Err(format!("图片超过 8 MiB：{rel}")); }
    Ok(ExportAsset { bytes, mime })
}
#[tauri::command]
pub fn read_export_asset(workspace: State<'_, WorkspaceState>, root: String, path: String) -> Result<ExportAsset, String> { read_asset(&workspace.root(&root).map_err(|e| e.to_string())?, &path) }

#[derive(Clone, Copy, PartialEq, Eq)]
enum PrintPhase { Pending, Completed, Abandoned, Settled }
struct PrintTracker(Mutex<PrintPhase>);
impl PrintTracker {
    fn new() -> Self { Self(Mutex::new(PrintPhase::Pending)) }
    // true means a timed-out print completed late and needs cleanup only.
    fn completed(&self) -> Option<bool> {
        let mut phase = self.0.lock().unwrap();
        match *phase {
            PrintPhase::Pending => { *phase = PrintPhase::Completed; Some(false) },
            PrintPhase::Abandoned => { *phase = PrintPhase::Settled; Some(true) },
            _ => None,
        }
    }
    fn abandon(&self) -> bool {
        let mut phase = self.0.lock().unwrap();
        match *phase {
            PrintPhase::Pending => { *phase = PrintPhase::Abandoned; false },
            PrintPhase::Completed => { *phase = PrintPhase::Settled; true },
            _ => false,
        }
    }
}
fn finish_pdf(temp: &TempOutput, destination: &Destination) -> Result<(), String> {
    let mut file = OpenOptions::new().read(true).write(true).open(&temp.path).map_err(|e| e.to_string())?;
    let mut header = [0; 5]; file.read_exact(&mut header).map_err(|e| e.to_string())?;
    if &header != b"%PDF-" { return Err("PDF 输出无效".into()); }
    file.sync_all().map_err(|e| e.to_string())?; drop(file); temp.commit(destination)
}

#[tauri::command]
pub async fn print_export_pdf(window: WebviewWindow, state: State<'_, ExportState>, grant: String) -> Result<(), String> {
    #[cfg(not(windows))]
    { let _ = (window, state, grant); Err("PDF 导出目前仅支持 Windows 桌面版".into()) }
    #[cfg(windows)]
    {
        let owner = window.label().to_owned();
        let destination = state.consume(&owner, ExportFormat::Pdf, &grant)?;
        let (temp, file) = match TempOutput::create(&destination, ExportFormat::Pdf) { Ok(value) => value, Err(error) => { state.finish_print(&owner); return Err(error); } }; drop(file);
        let temp = Arc::new(temp); let tracker = Arc::new(PrintTracker::new());
        let (tx, mut rx) = tauri::async_runtime::channel(1);
        let callback_temp = temp.clone(); let callback_tracker = tracker.clone(); let callback_state = state.inner().clone(); let callback_window = window.clone(); let callback_owner = owner.clone();
        let start = window.with_webview(move |platform| {
            use windows::core::{Interface, PCWSTR};
            use webview2_com::{PrintToPdfCompletedHandler, Microsoft::Web::WebView2::Win32::{ICoreWebView2_7, ICoreWebView2Environment6}};
            let error_tx = tx.clone();
            let result = (|| -> windows::core::Result<()> {
                let core = unsafe { platform.controller().CoreWebView2()?.cast::<ICoreWebView2_7>()? };
                let settings = unsafe { platform.environment().cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()? };
                unsafe { settings.SetShouldPrintBackgrounds(true)?; }
                let wide: Vec<u16> = callback_temp.path.as_os_str().to_string_lossy().encode_utf16().chain(Some(0)).collect();
                let handler = PrintToPdfCompletedHandler::create(Box::new(move |hr, success| {
                    match callback_tracker.completed() {
                      Some(true) => {
                        let _ = fs::remove_file(&callback_temp.path); callback_state.finish_print(&callback_owner);
                        let _ = callback_window.emit(PDF_SETTLED_EVENT, ());
                      },
                      Some(false) => { let _ = tx.try_send(hr.map_err(|e| e.to_string()).and_then(|_| if success { Ok(()) } else { Err("WebView2 未能生成 PDF".into()) })); },
                      None => {},
                    }
                    Ok(())
                }));
                unsafe { core.PrintToPdf(PCWSTR(wide.as_ptr()), &settings, &handler)?; }
                Ok(())
            })();
            if let Err(error) = result { let _ = error_tx.try_send(Err(error.to_string())); }
        });
        if let Err(error) = start { state.finish_print(&owner); return Err(error.to_string()); }
        let result = match tokio::time::timeout(PDF_TIMEOUT, rx.recv()).await {
            Ok(Some(value)) => value,
            Ok(None) => Err("PDF 回调连接中断".into()),
            Err(_) => {
                if tracker.abandon() { let _ = fs::remove_file(&temp.path); state.finish_print(&owner); let _ = window.emit(PDF_SETTLED_EVENT, ()); }
                return Err("PDF_TIMEOUT_PENDING：PDF 导出超时，等待后台打印结束；原文件未覆盖".into());
            }
        };
        let result = result.and_then(|_| finish_pdf(&temp, &destination));
        state.finish_print(&owner); result
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn png_authorization_dimensions_and_atomic_write() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("long.png"); let state = ExportState::default();
        let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
        bytes.extend_from_slice(&1080u32.to_be_bytes()); bytes.extend_from_slice(&2000u32.to_be_bytes());
        bytes.extend_from_slice(&[0; 9]); bytes.extend_from_slice(b"\0\0\0\0IEND\xaeB`\x82");
        let key = grant(&state, &path, ExportFormat::Png);
        assert!(write_png(&state, "other", &key, &bytes).is_err());
        write_png(&state, "main", &key, &bytes).unwrap(); assert_eq!(fs::read(&path).unwrap(), bytes);
        assert!(write_png(&state, "main", &key, &bytes).is_err());
        bytes[20..24].copy_from_slice(&40000u32.to_be_bytes()); assert!(write_png(&state, "main", "none", &bytes).unwrap_err().contains("上限"));
        assert!(write_png(&state, "main", "none", b"bad PNG").is_err());
    }
    #[test]
    fn docx_is_validated_and_written_atomically_through_single_use_grant() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("可编辑公式.docx"); fs::write(&path, b"old document").unwrap();
        let state = ExportState::default(); let key = grant(&state, &path, ExportFormat::Docx);
        let mut package = b"PK\x03\x04".to_vec(); package.extend_from_slice(b"[Content_Types].xmlword/document.xml"); package.extend_from_slice(&[0; 64]);
        assert!(write_docx(&state, "other", &key, &package).is_err());
        write_docx(&state, "main", &key, &package).unwrap(); assert_eq!(fs::read(&path).unwrap(), package);
        assert!(write_docx(&state, "main", &key, &package).is_err());
        let key = grant(&state, &path, ExportFormat::Docx);
        assert!(write_docx(&state, "main", &key, b"not a zip package").unwrap_err().contains("无效"));
        let key = grant(&state, &path, ExportFormat::Docx);
        let mut wrong_entries = b"PK\x03\x04".to_vec(); wrong_entries.extend_from_slice(b"word/document.xml");
        assert!(write_docx(&state, "main", &key, &wrong_entries).is_err());
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
    use super::*;
    const HTML: &str = "<!doctype html><html lang=\"zh-CN\"><body>未保存的中文</body></html>";
    fn grant(state: &ExportState, path: &Path, format: ExportFormat) -> String { state.issue("main", format, Destination::inspect(path, format, None).unwrap()).unwrap().grant }
    #[test]
    fn html_is_utf8_atomic_and_grant_is_single_use() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("中文.html"); fs::write(&path, "old").unwrap();
        let state = ExportState::default(); let key = grant(&state, &path, ExportFormat::Html);
        assert_eq!(key.len(), 64); write_html(&state, "main", &key, HTML).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), HTML); assert!(write_html(&state, "main", &key, HTML).is_err());
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
    #[test]
    fn grants_reject_missing_foreign_wrong_format_and_expired() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("doc.html"); let state = ExportState::default();
        assert!(state.consume("main", ExportFormat::Html, "missing").is_err());
        let key = grant(&state, &path, ExportFormat::Html);
        assert!(state.consume("other", ExportFormat::Html, &key).is_err()); assert!(state.consume("main", ExportFormat::Pdf, &key).is_err());
        state.0.lock().unwrap().grants.get_mut(&key).unwrap().expires = Instant::now() - Duration::from_secs(1);
        assert!(state.consume("main", ExportFormat::Html, &key).is_err()); assert!(!path.exists());
    }
    #[test]
    fn invalid_destination_and_source_alias_are_refused() {
        let dir = tempfile::tempdir().unwrap(); let source = dir.path().join("input.html"); fs::write(&source, "source").unwrap();
        assert!(Destination::inspect(&source, ExportFormat::Html, Some(&source)).is_err());
        let alias = dir.path().join("alias.html"); fs::hard_link(&source, &alias).unwrap();
        assert!(Destination::inspect(&alias, ExportFormat::Html, Some(&source)).is_err());
        assert!(Destination::inspect(Path::new("relative.html"), ExportFormat::Html, None).is_err());
        assert!(Destination::inspect(&dir.path().join("wrong.exe"), ExportFormat::Html, None).is_err());
        assert!(Destination::inspect(&dir.path().join("missing/doc.html"), ExportFormat::Html, None).is_err());
        assert!(Destination::inspect(dir.path(), ExportFormat::Html, None).is_err());
    }
    #[test]
    fn cancel_and_closed_overwrite_do_not_authorize_writes() {
        for result in [MessageDialogResult::No, MessageDialogResult::Cancel, MessageDialogResult::Ok, MessageDialogResult::Custom("Yes".into())] { assert!(!accepted_overwrite(result)); }
        assert!(accepted_overwrite(MessageDialogResult::Yes));
        assert!(ExportState::default().consume("main", ExportFormat::Html, "cancelled").is_err());
    }
    #[test]
    fn changed_or_created_destination_is_preserved() {
        for exists in [false, true] {
            let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("doc.html"); if exists { fs::write(&path, "old").unwrap(); }
            let state = ExportState::default(); let key = grant(&state, &path, ExportFormat::Html); fs::write(&path, "external change").unwrap();
            assert!(write_html(&state, "main", &key, HTML).is_err()); assert_eq!(fs::read_to_string(&path).unwrap(), "external change");
        }
    }
    #[test]
    fn replacement_with_same_size_and_time_is_detected_by_file_identity() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("doc.html"); fs::write(&path, "same").unwrap();
        let state = ExportState::default(); let key = grant(&state, &path, ExportFormat::Html);
        let previous = state.0.lock().unwrap().grants.get(&key).unwrap().destination.before.clone().unwrap();
        fs::remove_file(&path).unwrap(); fs::write(&path, "same").unwrap();
        File::options().write(true).open(&path).unwrap().set_times(fs::FileTimes::new().set_modified(previous.modified)).unwrap();
        // On some filesystems an immediately recycled ID is possible. Keep a separate
        // replacement inode/file alive before renaming to guarantee distinct identity.
        let other = dir.path().join("other"); fs::write(&other, "same").unwrap(); File::options().write(true).open(&other).unwrap().set_times(fs::FileTimes::new().set_modified(previous.modified)).unwrap(); fs::rename(&other, &path).unwrap();
        assert!(write_html(&state, "main", &key, HTML).is_err());
    }
    #[test]
    fn a_race_before_commit_preserves_target_and_cleans_temp() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("doc.html"); let destination = Destination::inspect(&path, ExportFormat::Html, None).unwrap();
        { let (temp, mut file) = TempOutput::create(&destination, ExportFormat::Html).unwrap(); file.write_all(HTML.as_bytes()).unwrap(); drop(file); fs::write(&path, "new").unwrap(); assert!(temp.commit(&destination).is_err()); }
        assert_eq!(fs::read_to_string(&path).unwrap(), "new"); assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
    #[test]
    fn html_size_and_type_are_bounded() {
        let state = ExportState::default(); assert!(write_html(&state, "main", "none", "oops").unwrap_err().contains("无效"));
        let huge = format!("<!doctype html>{}", "x".repeat(MAX_HTML_BYTES)); assert!(write_html(&state, "main", "none", &huge).unwrap_err().contains("64 MiB"));
    }
    #[test]
    fn assets_are_relative_allowlisted_and_stream_bounded() {
        let dir = tempfile::tempdir().unwrap(); let root = fs::canonicalize(dir.path()).unwrap(); fs::write(root.join("小图.png"), [1,2,3]).unwrap();
        let asset = read_asset(&root, "小图.png").unwrap(); assert_eq!(asset.bytes, [1,2,3]); assert_eq!(asset.mime, "image/png");
        assert!(read_asset(&root, "../out.png").is_err()); assert!(read_asset(&root, "C:/out.png").is_err()); assert!(read_asset(&root, "missing.png").is_err());
        fs::write(root.join("code.txt"), "text").unwrap(); assert!(read_asset(&root, "code.txt").is_err());
        File::create(root.join("large.png")).unwrap().set_len(MAX_IMAGE_BYTES + 1).unwrap(); assert!(read_asset(&root, "large.png").unwrap_err().contains("8 MiB"));
        assert!(WorkspaceState::default().root(root.to_str().unwrap()).is_err());
    }
    #[test]
    fn pdf_completion_success_and_failure_preserve_transaction_rules() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("doc.pdf"); fs::write(&path, "old PDF").unwrap();
        let destination = Destination::inspect(&path, ExportFormat::Pdf, None).unwrap();
        { let (temp, file) = TempOutput::create(&destination, ExportFormat::Pdf).unwrap(); drop(file); assert!(finish_pdf(&temp, &destination).is_err()); }
        assert_eq!(fs::read_to_string(&path).unwrap(), "old PDF");
        { let (temp, mut file) = TempOutput::create(&destination, ExportFormat::Pdf).unwrap(); file.write_all(b"%PDF-1.7\ntest").unwrap(); drop(file); finish_pdf(&temp, &destination).unwrap(); }
        assert!(fs::read(&path).unwrap().starts_with(b"%PDF-")); assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
    #[test]
    fn pdf_timeout_and_late_callback_cannot_commit_or_print_concurrently() {
        let tracker = PrintTracker::new(); assert!(!tracker.abandon()); assert_eq!(tracker.completed(), Some(true)); assert_eq!(tracker.completed(), None);
        let tracker = PrintTracker::new(); assert_eq!(tracker.completed(), Some(false)); assert!(tracker.abandon()); assert_eq!(tracker.completed(), None);
        let dir = tempfile::tempdir().unwrap(); let state = ExportState::default();
        let first = grant(&state, &dir.path().join("one.pdf"), ExportFormat::Pdf); let second = grant(&state, &dir.path().join("two.pdf"), ExportFormat::Pdf);
        state.consume("main", ExportFormat::Pdf, &first).unwrap(); assert!(state.consume("main", ExportFormat::Pdf, &second).is_err()); state.finish_print("main"); state.consume("main", ExportFormat::Pdf, &second).unwrap();
    }
    #[cfg(windows)]
    #[test]
    fn junction_escape_and_replaced_parent_are_rejected() {
        use std::os::windows::process::CommandExt;
        let dir = tempfile::tempdir().unwrap(); let outside = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(dir.path()).unwrap(); let junction = root.join("escape");
        let result = std::process::Command::new("cmd.exe").args(["/C", "mklink", "/J"]).arg(&junction).arg(outside.path()).creation_flags(0x08000000).output().unwrap();
        assert!(result.status.success(), "junction fixture failed: {}", String::from_utf8_lossy(&result.stderr));
        fs::write(outside.path().join("image.png"), [1,2]).unwrap(); assert!(read_asset(&root, "escape/image.png").is_err());
        let parent = root.join("parent"); fs::create_dir(&parent).unwrap();
        let state = ExportState::default(); let key = grant(&state, &parent.join("doc.html"), ExportFormat::Html);
        fs::rename(&parent, root.join("previous-parent")).unwrap(); fs::create_dir(&parent).unwrap();
        assert!(write_html(&state, "main", &key, HTML).is_err()); assert!(!parent.join("doc.html").exists());
    }
}

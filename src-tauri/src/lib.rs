//! 应用入口：注册插件、全局状态与全部 Tauri command。
//!
//! 存储相关的 command 都在 `storage` 模块，契约说明见 `storage/mod.rs`。
//! `storage` 对外公开，便于将来在 `tests/` 下写集成测试直接调用其逻辑。

pub mod assets;
pub mod export;
pub mod integration;
pub mod git;
pub mod open_paths;
pub mod storage;

use std::path::Path;

use open_paths::{paths_from_argv, PendingOpenPaths, PATHS_AVAILABLE_EVENT};
use storage::{WatcherState, WorkspaceState};
use tauri::{Emitter, Manager};
#[cfg(desktop)]
use tauri_plugin_window_state::StateFlags;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let pending_paths = PendingOpenPaths::default();
    let builder = tauri::Builder::default().manage(pending_paths.clone());

    #[cfg(desktop)]
    let builder = {
        let callback_queue = pending_paths.clone();
        let builder = builder.plugin(tauri_plugin_single_instance::init(move |app, argv, cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }

            let paths = paths_from_argv(argv, Path::new(&cwd));
            if !paths.is_empty() {
                callback_queue.enqueue(paths);
                let _ = app.emit(PATHS_AVAILABLE_EVENT, ());
            }
        }));
        builder.plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_state_flags())
                .build(),
        )
    };

    #[cfg(not(desktop))]
    let builder = builder;

    builder
        // 必须先注册单实例插件；第二次启动时只由当前进程接收文件路径。
        .plugin(tauri_plugin_opener::init())
        // 目录选择器（R-01 选择工作区）
        .plugin(tauri_plugin_dialog::init())
        .manage(WorkspaceState::default())
        .manage(export::ExportState::default())
        .manage(WatcherState::default())
        // 工作区内图片：自定义协议（R-18）。边界校验与其它命令共用 storage::paths，
        // 只服务图片扩展名，不接受绝对路径。
        .register_asynchronous_uri_scheme_protocol(
            assets::ASSET_SCHEME,
            |context, request, responder| assets::handle(context, request, responder),
        )
        .setup(|app| {
            let cwd = std::env::current_dir().unwrap_or_default();
            let argv = std::env::args_os().map(|argument| argument.to_string_lossy().into_owned());
            let mut paths = paths_from_argv(argv, &cwd);
            if paths.is_empty() {
                if let Some(value) = std::env::var_os("MDREADER_PATHS") {
                    paths = open_paths::paths_from_environment(&value, &cwd);
                }
            }
            app.state::<PendingOpenPaths>().enqueue(paths);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_paths::take_pending_open_paths,
            storage::commands::open_workspace,
            storage::commands::close_workspace,
            storage::commands::inspect_external_path,
            storage::commands::list_directory,
            storage::commands::list_directory_limited,
            storage::commands::read_file,
            storage::commands::read_file_limited,
            storage::commands::write_file,
            storage::commands::create_file,
            storage::commands::create_directory,
            storage::commands::rename,
            storage::commands::remove,
            storage::commands::exists,
            storage::commands::watch_workspace,
            storage::commands::unwatch_workspace,
            export::prepare_export_destination,
            export::write_export_html,
            export::write_export_png,
            export::write_export_docx,
            export::save_recovered_document,
            export::read_export_asset,
            export::print_export_pdf,
            integration::association_status,
            integration::register_file_associations,
            integration::unregister_file_associations,
            integration::open_default_apps_settings,
            git::git_status,
            git::git_diff,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(desktop)]
fn window_state_flags() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION
}

#[cfg(all(test, desktop))]
mod window_state_tests {
    use super::*;

    #[test]
    fn 窗口状态仅持久化尺寸与位置() {
        let flags = window_state_flags();

        assert!(flags.contains(StateFlags::SIZE));
        assert!(flags.contains(StateFlags::POSITION));
        assert!(!flags.contains(StateFlags::MAXIMIZED));
        assert!(!flags.contains(StateFlags::FULLSCREEN));
    }
}

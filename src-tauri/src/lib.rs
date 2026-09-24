//! 应用入口：注册插件、全局状态与全部 Tauri command。
//!
//! 存储相关的 command 都在 `storage` 模块，契约说明见 `storage/mod.rs`。
//! `storage` 对外公开，便于将来在 `tests/` 下写集成测试直接调用其逻辑。

pub mod assets;
pub mod storage;

use storage::{WatcherState, WorkspaceState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // 目录选择器（R-01 选择工作区）
        .plugin(tauri_plugin_dialog::init())
        .manage(WorkspaceState::default())
        .manage(WatcherState::default())
        // 工作区内图片：自定义协议（R-18）。边界校验与其它命令共用 storage::paths，
        // 只服务图片扩展名，不接受绝对路径。
        .register_asynchronous_uri_scheme_protocol(
            assets::ASSET_SCHEME,
            |context, request, responder| assets::handle(context, request, responder),
        )
        .invoke_handler(tauri::generate_handler![
            storage::commands::open_workspace,
            storage::commands::inspect_external_path,
            storage::commands::list_directory,
            storage::commands::read_file,
            storage::commands::write_file,
            storage::commands::create_file,
            storage::commands::create_directory,
            storage::commands::rename,
            storage::commands::remove,
            storage::commands::exists,
            storage::commands::watch_workspace,
            storage::commands::unwatch_workspace,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

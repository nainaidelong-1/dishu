//! 应用入口：注册插件、全局状态与全部 Tauri command。
//!
//! 存储相关的 command 都在 `storage` 模块，契约说明见 `storage/mod.rs`。
//! `storage` 对外公开，便于将来在 `tests/` 下写集成测试直接调用其逻辑。

pub mod storage;

use storage::{WatcherState, WorkspaceState};

/// 脚手架自带的示例命令。
/// 前端换成真实界面（文件树 + 编辑器）后即删除——保留至今是为了让示例界面在
/// 每次提交时都仍然可用，避免留下一个点了就报错的按钮。
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // 目录选择器（R-01 选择工作区）
        .plugin(tauri_plugin_dialog::init())
        .manage(WorkspaceState::default())
        .manage(WatcherState::default())
        .invoke_handler(tauri::generate_handler![
            greet,
            storage::commands::open_workspace,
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

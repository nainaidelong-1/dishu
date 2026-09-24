// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
mod windows_single_instance;

fn main() {
    // The packaging script uses this mode to verify the exact binary before copying it.
    if std::env::args_os().any(|arg| arg == "--verify-embedded-frontend") {
        std::process::exit(if cfg!(feature = "custom-protocol") {
            0
        } else {
            2
        });
    }

    // Forward repeated launches before Tauri/WebView2 starts. A second process must not
    // wait inside WebView initialization without ever creating a visible window.
    #[cfg(windows)]
    match windows_single_instance::forward_to_running_instance() {
        Ok(true) => return,
        Ok(false) => {}
        Err(error) => {
            windows_single_instance::show_startup_error(&error);
            std::process::exit(3);
        }
    }

    mdreader_lib::run()
}

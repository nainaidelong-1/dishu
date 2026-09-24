// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The packaging script uses this mode to verify the exact binary before copying it.
    if std::env::args_os().any(|arg| arg == "--verify-embedded-frontend") {
        std::process::exit(if cfg!(feature = "custom-protocol") { 0 } else { 2 });
    }

    mdreader_lib::run()
}

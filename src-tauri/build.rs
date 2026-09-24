fn main() {
    let is_release = std::env::var("PROFILE").as_deref() == Ok("release");
    let embeds_frontend = std::env::var_os("CARGO_FEATURE_CUSTOM_PROTOCOL").is_some();
    if is_release && !embeds_frontend {
        panic!(
            "Release builds must embed frontend assets. Run `npm run build:exe` or pass `--features custom-protocol`."
        );
    }

    tauri_build::build()
}

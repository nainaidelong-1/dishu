//! Per-user Windows Open With registration. Never edits UserChoice or extension defaults.
use serde::Serialize;
use std::path::Path;

const PROG_ID: &str = "mdreader.Markdown";
const APP_KEY: &str = "Software\\Classes\\Applications\\mdreader.exe";
const PROG_KEY: &str = "Software\\Classes\\mdreader.Markdown";
const OWNER: &str = "mdreader.association.v1";
const EXTENSIONS: [&str; 4] = [".md", ".markdown", ".mdown", ".mkd"];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssociationStatus {
    pub supported: bool,
    pub registered: bool,
    pub executable: String,
    pub registered_executable: Option<String>,
}

trait Registry {
    fn read(&self, key: &str, name: &str) -> Result<Option<String>, String>;
    fn write(&mut self, key: &str, name: &str, value: &str) -> Result<(), String>;
    fn delete_value(&mut self, key: &str, name: &str) -> Result<(), String>;
    fn delete_empty_key(&mut self, key: &str) -> Result<(), String>;
}

fn open_command(executable: &Path) -> Result<String, String> {
    let value = crate::storage::paths::display_path(executable);
    if !executable.is_absolute() || value.contains(['"', '\0', '\r', '\n']) {
        return Err("程序路径无效，无法注册打开方式".into());
    }
    Ok(format!("\"{value}\" \"%1\""))
}

fn status(registry: &impl Registry, executable: &Path) -> Result<AssociationStatus, String> {
    let command = open_command(executable)?;
    let mut registered = true;
    for key in [PROG_KEY, APP_KEY] {
        registered &= registry.read(key, "mdreaderOwner")?.as_deref() == Some(OWNER)
            && registry.read(&format!("{key}\\shell\\open\\command"), "")?.as_deref() == Some(command.as_str());
    }
    for extension in EXTENSIONS {
        registered &= registry.read(&format!("Software\\Classes\\{extension}\\OpenWithProgids"), PROG_ID)?.is_some();
    }
    Ok(AssociationStatus {
        supported: true,
        registered,
        executable: crate::storage::paths::display_path(executable),
        registered_executable: registry.read(PROG_KEY, "mdreaderExecutable")?,
    })
}

fn register(registry: &mut impl Registry, executable: &Path) -> Result<(), String> {
    let command = open_command(executable)?;
    // A relocated copy may update a registration made by mdreader, but not a foreign handler.
    for key in [PROG_KEY, APP_KEY] {
        let marker = registry.read(key, "mdreaderOwner")?;
        if marker.as_deref() != Some(OWNER)
            && (marker.is_some() || registry.read(key, "")?.is_some()
                || registry.read(&format!("{key}\\shell\\open\\command"), "")?.is_some()) {
            return Err("同名打开方式已由其他程序占用，未修改注册信息".into());
        }
    }
    for key in [PROG_KEY, APP_KEY] {
        registry.write(key, "mdreaderOwner", OWNER)?;
        registry.write(key, "mdreaderExecutable", &crate::storage::paths::display_path(executable))?;
        registry.write(key, "", "地书 Markdown 文档")?;
        registry.write(key, "FriendlyAppName", "地书")?;
        registry.write(&format!("{key}\\shell\\open\\command"), "", &command)?;
    }
    for extension in EXTENSIONS {
        registry.write(&format!("Software\\Classes\\{extension}\\OpenWithProgids"), PROG_ID, "")?;
        registry.write(&format!("{APP_KEY}\\SupportedTypes"), extension, "")?;
    }
    Ok(())
}

fn unregister(registry: &mut impl Registry, executable: &Path) -> Result<(), String> {
    let command = open_command(executable)?;
    let mut owned = Vec::new();
    for key in [PROG_KEY, APP_KEY] {
        if registry.read(key, "mdreaderOwner")?.as_deref() == Some(OWNER)
            && registry.read(&format!("{key}\\shell\\open\\command"), "")?.as_deref() == Some(command.as_str()) { owned.push(key); }
    }
    if owned.contains(&PROG_KEY) {
        for extension in EXTENSIONS {
            let key = format!("Software\\Classes\\{extension}\\OpenWithProgids");
            registry.delete_value(&key, PROG_ID)?;
            registry.delete_empty_key(&key)?;
        }
    }
    for key in owned {
        if key == APP_KEY {
            for extension in EXTENSIONS { registry.delete_value(&format!("{key}\\SupportedTypes"), extension)?; }
            registry.delete_empty_key(&format!("{key}\\SupportedTypes"))?;
        }
        registry.delete_value(&format!("{key}\\shell\\open\\command"), "")?;
        for tail in ["\\shell\\open\\command", "\\shell\\open", "\\shell"] {
            registry.delete_empty_key(&format!("{key}{tail}"))?;
        }
        for name in ["", "FriendlyAppName", "mdreaderOwner", "mdreaderExecutable"] { registry.delete_value(key, name)?; }
        registry.delete_empty_key(key)?;
    }
    Ok(())
}

#[cfg(windows)]
mod windows_registry {
    use super::*;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::System::Registry::*;
    pub struct CurrentUser;
    fn wide(value: &str) -> Vec<u16> { value.encode_utf16().chain(Some(0)).collect() }
    fn failure(code: u32) -> String { format!("Windows 注册表操作失败：{}", std::io::Error::from_raw_os_error(code as i32)) }
    struct Key(HKEY);
    impl Drop for Key { fn drop(&mut self) { unsafe { RegCloseKey(self.0); } } }
    fn open(key: &str, access: u32) -> Result<Option<Key>, String> {
        let mut handle = null_mut();
        let result = unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, wide(key).as_ptr(), 0, access, &mut handle) };
        match result { 0 => Ok(Some(Key(handle))), 2 => Ok(None), code => Err(failure(code)) }
    }
    impl Registry for CurrentUser {
        fn read(&self, key: &str, name: &str) -> Result<Option<String>, String> {
            let Some(key) = open(key, KEY_QUERY_VALUE)? else { return Ok(None); };
            let name = wide(name); let mut size = 0; let mut kind = 0;
            let result = unsafe { RegQueryValueExW(key.0, name.as_ptr(), null(), &mut kind, null_mut(), &mut size) };
            if result == 2 { return Ok(None); }
            if result != 0 { return Err(failure(result)); }
            if size > 32768 { return Err("打开方式注册值过长".into()); }
            if kind != REG_SZ && kind != REG_NONE { return Err("打开方式注册项已被其他类型的值占用，未修改注册信息".into()); }
            if kind == REG_NONE { return Ok(Some(String::new())); }
            let mut value = vec![0u16; (size as usize + 1) / 2 + 1];
            let result = unsafe { RegQueryValueExW(key.0, name.as_ptr(), null(), &mut kind, value.as_mut_ptr().cast(), &mut size) };
            if result != 0 { return Err(failure(result)); }
            let count = value.iter().position(|c| *c == 0).unwrap_or(value.len());
            Ok(Some(String::from_utf16_lossy(&value[..count])))
        }
        fn write(&mut self, key: &str, name: &str, value: &str) -> Result<(), String> {
            let mut handle = null_mut();
            let result = unsafe { RegCreateKeyExW(HKEY_CURRENT_USER, wide(key).as_ptr(), 0, null(), REG_OPTION_NON_VOLATILE, KEY_SET_VALUE, null(), &mut handle, null_mut()) };
            if result != 0 { return Err(failure(result)); }
            let handle = Key(handle); let value = wide(value);
            let result = unsafe { RegSetValueExW(handle.0, wide(name).as_ptr(), 0, REG_SZ, value.as_ptr().cast(), (value.len() * 2) as u32) };
            if result == 0 { Ok(()) } else { Err(failure(result)) }
        }
        fn delete_value(&mut self, key: &str, name: &str) -> Result<(), String> {
            let Some(key) = open(key, KEY_SET_VALUE)? else { return Ok(()); };
            let result = unsafe { RegDeleteValueW(key.0, wide(name).as_ptr()) };
            if result == 0 || result == 2 { Ok(()) } else { Err(failure(result)) }
        }
        fn delete_empty_key(&mut self, key: &str) -> Result<(), String> {
            let Some(handle) = open(key, KEY_READ)? else { return Ok(()); };
            let mut subkeys = 0; let mut values = 0;
            let result = unsafe { RegQueryInfoKeyW(handle.0, null_mut(), null_mut(), null(), &mut subkeys, null_mut(), null_mut(), &mut values, null_mut(), null_mut(), null_mut(), null_mut()) };
            if result != 0 { return Err(failure(result)); }
            drop(handle);
            if subkeys != 0 || values != 0 { return Ok(()); }
            let result = unsafe { RegDeleteKeyW(HKEY_CURRENT_USER, wide(key).as_ptr()) };
            if result == 0 || result == 2 { Ok(()) } else { Err(failure(result)) }
        }
    }
    pub fn notify() { unsafe { windows_sys::Win32::UI::Shell::SHChangeNotify(0x08000000, 0, null(), null()); } }
    pub fn settings() -> Result<(), String> {
        let result = unsafe { windows_sys::Win32::UI::Shell::ShellExecuteW(null_mut(), wide("open").as_ptr(), wide("ms-settings:defaultapps").as_ptr(), null(), null(), 1) };
        if result as isize > 32 { Ok(()) } else { Err("无法打开 Windows 默认应用设置".into()) }
    }
}

#[tauri::command]
pub fn association_status() -> Result<AssociationStatus, String> {
    let executable = std::env::current_exe().map_err(|error| error.to_string())?;
    #[cfg(windows)] { status(&windows_registry::CurrentUser, &executable) }
    #[cfg(not(windows))] { Ok(AssociationStatus { supported: false, registered: false, executable: executable.display().to_string(), registered_executable: None }) }
}
#[tauri::command]
pub fn register_file_associations() -> Result<AssociationStatus, String> {
    #[cfg(windows)] {
        let executable = std::env::current_exe().map_err(|error| error.to_string())?;
        register(&mut windows_registry::CurrentUser, &executable)?;
        windows_registry::notify(); association_status()
    }
    #[cfg(not(windows))] { Err("文件关联目前仅支持 Windows".into()) }
}
#[tauri::command]
pub fn unregister_file_associations() -> Result<AssociationStatus, String> {
    #[cfg(windows)] {
        let executable = std::env::current_exe().map_err(|error| error.to_string())?;
        unregister(&mut windows_registry::CurrentUser, &executable)?;
        windows_registry::notify(); association_status()
    }
    #[cfg(not(windows))] { Err("文件关联目前仅支持 Windows".into()) }
}
#[tauri::command]
pub fn open_default_apps_settings() -> Result<(), String> {
    #[cfg(windows)] { windows_registry::settings() }
    #[cfg(not(windows))] { Err("文件关联目前仅支持 Windows".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;
    #[derive(Default)] struct MockRegistry(BTreeMap<(String, String), String>);
    impl Registry for MockRegistry {
        fn read(&self, key: &str, name: &str) -> Result<Option<String>, String> { Ok(self.0.get(&(key.into(), name.into())).cloned()) }
        fn write(&mut self, key: &str, name: &str, value: &str) -> Result<(), String> { self.0.insert((key.into(), name.into()), value.into()); Ok(()) }
        fn delete_value(&mut self, key: &str, name: &str) -> Result<(), String> { self.0.remove(&(key.into(), name.into())); Ok(()) }
        fn delete_empty_key(&mut self, _: &str) -> Result<(), String> { Ok(()) }
    }
    fn exe() -> &'static Path { if cfg!(windows) { Path::new(r"C:\含 空格\mdreader.exe") } else { Path::new("/home/user/mdreader") } }
    #[test] fn registration_quotes_paths_and_preserves_defaults() {
        let mut registry = MockRegistry::default();
        registry.write("Software\\Classes\\.md", "", "Other.App").unwrap();
        register(&mut registry, exe()).unwrap();
        assert!(status(&registry, exe()).unwrap().registered);
        assert_eq!(registry.read(PROG_KEY, "FriendlyAppName").unwrap().as_deref(), Some("地书"));
        assert_eq!(registry.read(APP_KEY, "FriendlyAppName").unwrap().as_deref(), Some("地书"));
        assert_eq!(registry.read("Software\\Classes\\.md", "").unwrap().as_deref(), Some("Other.App"));
        assert!(open_command(exe()).unwrap().ends_with("\" \"%1\""));
        assert!(registry.0.keys().all(|(key, _)| key.starts_with("Software\\Classes\\") && !key.contains("UserChoice")));
    }
    #[test] fn unregister_removes_only_owned_values() {
        let mut registry = MockRegistry::default(); register(&mut registry, exe()).unwrap();
        registry.write(PROG_KEY, "ForeignValue", "keep").unwrap();
        registry.write("Software\\Classes\\.md\\OpenWithProgids", "Other.App", "keep").unwrap();
        unregister(&mut registry, exe()).unwrap();
        assert!(!status(&registry, exe()).unwrap().registered);
        assert_eq!(registry.0.len(), 2);
    }
    #[test] fn rebranding_updates_owned_registration_to_chinese_executable() {
        let mut registry = MockRegistry::default();
        register(&mut registry, exe()).unwrap();
        let renamed = if cfg!(windows) { Path::new(r"C:\地书\地书.exe") } else { Path::new("/home/user/地书") };
        register(&mut registry, renamed).unwrap();
        assert!(status(&registry, renamed).unwrap().registered);
        assert_eq!(registry.read(PROG_KEY, "FriendlyAppName").unwrap().as_deref(), Some("地书"));
        assert_eq!(registry.read(&format!("{PROG_KEY}\\shell\\open\\command"), "").unwrap().as_deref(), Some(open_command(renamed).unwrap().as_str()));
    }
    #[test] fn unregister_does_not_remove_a_different_installation() {
        let mut registry = MockRegistry::default(); register(&mut registry, exe()).unwrap();
        let other = if cfg!(windows) { Path::new(r"D:\other\mdreader.exe") } else { Path::new("/other/mdreader") };
        let previous = registry.0.clone(); unregister(&mut registry, other).unwrap(); assert_eq!(registry.0, previous);
        register(&mut registry, other).unwrap(); assert!(status(&registry, other).unwrap().registered);
    }
    #[test] fn refuses_foreign_program_keys_and_invalid_paths() {
        let mut registry = MockRegistry::default(); registry.write(PROG_KEY, "", "Other.App").unwrap();
        let previous = registry.0.clone(); assert!(register(&mut registry, exe()).is_err()); assert_eq!(registry.0, previous);
        assert!(open_command(Path::new("relative.exe")).is_err());
    }
    #[test] fn unreadable_or_foreign_typed_values_are_not_treated_as_absent() {
        struct ForeignType;
        impl Registry for ForeignType {
            fn read(&self, _: &str, _: &str) -> Result<Option<String>, String> { Err("注册项被 REG_EXPAND_SZ 值占用".into()) }
            fn write(&mut self, _: &str, _: &str, _: &str) -> Result<(), String> { panic!("must not overwrite occupied values"); }
            fn delete_value(&mut self, _: &str, _: &str) -> Result<(), String> { panic!("must not delete unknown values"); }
            fn delete_empty_key(&mut self, _: &str) -> Result<(), String> { panic!("must not delete unknown keys"); }
        }
        assert!(register(&mut ForeignType, exe()).unwrap_err().contains("占用"));
        assert!(unregister(&mut ForeignType, exe()).unwrap_err().contains("占用"));
        assert!(status(&ForeignType, exe()).unwrap_err().contains("占用"));
    }
}

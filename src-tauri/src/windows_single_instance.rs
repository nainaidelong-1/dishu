//! Early Windows launch forwarding for R-34.
//!
//! Tauri's single-instance plugin remains the owner of the mutex and receiving window.
//! Forwarding here avoids initializing another WebView2 process before the plugin can exit it.

use std::ptr;
use std::thread;
use std::time::Duration;

use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_FILE_NOT_FOUND, HWND};
use windows_sys::Win32::System::DataExchange::COPYDATASTRUCT;
use windows_sys::Win32::System::Threading::{OpenMutexW, MUTEX_MODIFY_STATE};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, FindWindowW, GetWindowThreadProcessId, MessageBoxW,
    SendMessageTimeoutW, MB_ICONERROR, MB_OK, SMTO_ABORTIFHUNG, SMTO_BLOCK, SMTO_ERRORONEXIT,
    WM_COPYDATA,
};

const APP_IDENTIFIER: &str = "com.mdreader.app";
// tauri-plugin-single-instance 2.4.5's Windows WM_COPYDATA identifier.
const SINGLE_INSTANCE_MESSAGE: usize = 1542;
const FORWARD_TIMEOUT_MS: u32 = 2_000;

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn payload(cwd: &str, argv: &[String]) -> Vec<u8> {
    format!("{cwd}|{}\0", argv.join("|")).into_bytes()
}

fn existing_mutex(name: &[u16]) -> bool {
    let handle = unsafe { OpenMutexW(MUTEX_MODIFY_STATE, 0, name.as_ptr()) };
    if handle.is_null() {
        // Access denied also means an instance exists; never start another blind process.
        return unsafe { GetLastError() } != ERROR_FILE_NOT_FOUND;
    }
    unsafe { CloseHandle(handle) };
    true
}

fn receiver_window(class_name: &[u16], window_name: &[u16]) -> HWND {
    unsafe { FindWindowW(class_name.as_ptr(), window_name.as_ptr()) }
}

pub fn forward_to_running_instance() -> Result<bool, String> {
    let class_name = wide(&format!("{APP_IDENTIFIER}-sic"));
    let window_name = wide(&format!("{APP_IDENTIFIER}-siw"));
    let mutex_name = wide(&format!("{APP_IDENTIFIER}-sim"));

    let mut window = receiver_window(&class_name, &window_name);
    if window.is_null() && !existing_mutex(&mutex_name) {
        return Ok(false);
    }

    // Another instance may have created its mutex but not its message window yet.
    for _ in 0..40 {
        if !window.is_null() {
            break;
        }
        thread::sleep(Duration::from_millis(50));
        window = receiver_window(&class_name, &window_name);
    }
    if window.is_null() {
        return Err("检测到已有 mdreader 进程，但它的启动窗口没有响应。请在任务管理器中结束无窗口的 mdreader.exe 后重试。".into());
    }

    let mut owner_pid = 0;
    unsafe { GetWindowThreadProcessId(window, &mut owner_pid) };
    if owner_pid != 0 {
        unsafe { AllowSetForegroundWindow(owner_pid) };
    }

    let cwd = std::env::current_dir().unwrap_or_default();
    let argv = std::env::args().collect::<Vec<_>>();
    let data = payload(cwd.to_str().unwrap_or_default(), &argv);
    let byte_count = u32::try_from(data.len()).map_err(|_| "启动参数过长".to_string())?;
    let copy_data = COPYDATASTRUCT {
        dwData: SINGLE_INSTANCE_MESSAGE,
        cbData: byte_count,
        lpData: data.as_ptr() as *mut _,
    };
    let mut handled = 0usize;
    let sent = unsafe {
        SendMessageTimeoutW(
            window,
            WM_COPYDATA,
            0,
            &copy_data as *const _ as isize,
            SMTO_ABORTIFHUNG | SMTO_BLOCK | SMTO_ERRORONEXIT,
            FORWARD_TIMEOUT_MS,
            &mut handled,
        )
    };
    if sent == 0 || handled == 0 {
        return Err(format!(
            "已有 mdreader 进程（PID {owner_pid}）未能接收启动请求。请关闭该进程后重试。"
        ));
    }
    Ok(true)
}

pub fn show_startup_error(message: &str) {
    let title = wide("mdreader 启动失败");
    let message = wide(message);
    unsafe {
        MessageBoxW(
            ptr::null_mut(),
            message.as_ptr(),
            title.as_ptr(),
            MB_OK | MB_ICONERROR,
        )
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 转发格式保留中文路径与空格并以零结尾() {
        let argv = vec![
            r"D:\桌面\md阅读器\mdreader.exe".to_string(),
            r"C:\研究 资料\笔记.md".to_string(),
        ];
        let message = payload(r"D:\桌面\md阅读器", &argv);
        assert_eq!(
            message,
            "D:\\桌面\\md阅读器|D:\\桌面\\md阅读器\\mdreader.exe|C:\\研究 资料\\笔记.md\0"
                .as_bytes()
        );
    }

    #[test]
    fn 单实例协议标识与应用配置一致() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("valid Tauri config");
        assert_eq!(config["identifier"], APP_IDENTIFIER);
    }
}

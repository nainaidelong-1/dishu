//! 命令行与单实例传入路径的暂存队列（R-34）。

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use tauri::State;

pub const PATHS_AVAILABLE_EVENT: &str = "app://open-paths-available";

/// Uses the platform PATH separator, preserving spaces in directory names.
pub fn paths_from_environment(value: &std::ffi::OsStr, cwd: &Path) -> Vec<String> {
    paths_from_arguments(std::env::split_paths(value).map(|path| path.to_string_lossy().into_owned()), cwd)
}

#[derive(Clone, Default)]
pub struct PendingOpenPaths(Arc<Mutex<VecDeque<String>>>);

impl PendingOpenPaths {
    pub fn enqueue(&self, paths: impl IntoIterator<Item = String>) {
        let mut pending = self.0.lock().expect("启动路径队列锁中毒");
        pending.extend(paths);
    }

    fn take(&self) -> Vec<String> {
        let mut pending = self.0.lock().expect("启动路径队列锁中毒");
        std::mem::take(&mut *pending).into_iter().collect()
    }
}

/// 把进程参数中的相对路径按启动目录补成绝对路径，并忽略开关和 URL。
pub fn paths_from_arguments<I, S>(arguments: I, cwd: &Path) -> Vec<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    arguments
        .into_iter()
        .filter_map(|argument| {
            let argument = argument.as_ref();
            if argument.is_empty() || argument.starts_with('-') || argument.contains("://") {
                return None;
            }

            let path = PathBuf::from(argument);
            let absolute = if path.is_absolute() {
                path
            } else {
                cwd.join(path)
            };
            Some(crate::storage::paths::display_path(&absolute))
        })
        .collect()
}

/// 单实例插件和当前进程参数都包含可执行文件名，先剔除它再解析用户参数。
pub fn paths_from_argv<I, S>(argv: I, cwd: &Path) -> Vec<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    paths_from_arguments(argv.into_iter().skip(1), cwd)
}

#[tauri::command]
pub fn take_pending_open_paths(state: State<'_, PendingOpenPaths>) -> Vec<String> {
    state.take()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn environment_paths_preserve_spaces_and_resolve_relative_paths() {
        let value = std::env::join_paths([PathBuf::from("notes folder"), PathBuf::from("other")]).unwrap();
        let cwd = PathBuf::from(r"C:\launch");
        let paths = paths_from_environment(&value, &cwd);
        assert_eq!(paths.len(), 2);
        assert_eq!(paths[0], crate::storage::paths::display_path(&cwd.join("notes folder")));
    }

    #[test]
    fn 通知事件名固定() {
        assert_eq!(PATHS_AVAILABLE_EVENT, "app://open-paths-available");
    }

    #[test]
    fn 参数路径按启动目录转成绝对路径并跳过开关与_url() {
        let cwd = PathBuf::from(r"C:\launch folder");
        let paths = paths_from_arguments(
            [
                r"notes\draft file.md",
                r"D:\plans\todo.md",
                "--debug",
                "https://example.com/doc",
            ],
            &cwd,
        );

        assert_eq!(
            paths,
            vec![r"C:\launch folder\notes\draft file.md", r"D:\plans\todo.md",]
        );
    }

    #[test]
    fn argv_首项可执行文件不会被当作文档打开() {
        let cwd = PathBuf::from(r"C:\launch");
        let paths = paths_from_argv([r"C:\program files\mdreader.exe", r"notes\draft.md"], &cwd);

        assert_eq!(paths, vec![r"C:\launch\notes\draft.md"]);
    }

    #[test]
    fn 队列按顺序返回并在读取后清空() {
        let pending = PendingOpenPaths::default();
        pending.enqueue(["C:\\a.md".into(), "C:\\b.md".into()]);

        assert_eq!(pending.take(), vec!["C:\\a.md", "C:\\b.md"]);
        assert!(pending.take().is_empty());
    }
}

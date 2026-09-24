//! StorageProvider 的 Rust 实现。
//!
//! 与前端 `src/storage/types.ts` 的契约**一一对应**，具体映射：
//!
//! | 前端 (TS) | 后端 (Rust) | 序列化约定 |
//! |---|---|---|
//! | `openWorkspace` | `open_workspace` | 入参 `root`，返回 `{ root, name }` |
//! | `closeWorkspace` | `close_workspace` | 注销指定根目录并停止监听，不删除目录 |
//! | 外部路径解析 | `inspect_external_path` | 绝对路径返回 `{ root, filePath }`，不改变已加载根目录 |
//! | `listDirectory` | `list_directory` | 返回 `DirEntry[]`，`kind: "file" \| "directory"` |
//! | `readFile` | `read_file` | 返回 `{ path, text, eol, encoding, mtimeMs }` |
//! | `writeFile` | `write_file` | 入参 `expectedMtimeMs` / `eol` / `encoding`，返回 `{ mtimeMs }` |
//! | `createFile` / `createDirectory` | `create_file` / `create_directory` | |
//! | `rename` / `remove` / `exists` | `rename` / `remove` / `exists` | |
//! | `watch` | `watch_workspace` / `unwatch_workspace` | 每个根目录独立监听，事件含 `root` |
//!
//! 错误统一序列化为 `{ kind, path, message }`，其中 `kind` 的取值与前端各类错误一一对应
//! （`NotFound` / `AlreadyExists` / `Conflict` / `OutsideWorkspace` / `WrongKind` / `Io`）。
//! `mod tests` 里有一条契约测试专门盯住这些字段名与取值，防止两侧漂移。

pub mod commands;
pub mod err;
pub mod fsops;
pub mod paths;
pub mod text;

pub use commands::{
    ChangeKind, ExternalPathTarget, FileChange, WatcherState, WorkspaceInfo, WorkspaceState,
    WriteResult, CHANGE_EVENT,
};
pub use err::{StorageError, StorageErrorKind};
pub use fsops::{DirEntry, EntryKind, FileContent};
pub use text::Eol;

// 注意：命令函数**不要**在这里重导出。
// `tauri::generate_handler!` 会按 `<路径>::__tauri_command_name_<名字>` 去找宏生成的隐藏项，
// 这些隐藏项只存在于命令的**定义模块**（即 `storage::commands`）里，
// 因此注册时必须写全路径 `storage::commands::xxx`，否则会编译失败。

#[cfg(test)]
mod contract_tests {
    use super::*;

    fn keys(value: &serde_json::Value) -> Vec<String> {
        let mut keys: Vec<String> = value
            .as_object()
            .expect("应为 JSON 对象")
            .keys()
            .cloned()
            .collect();
        keys.sort();
        keys
    }

    /// 契约测试：字段名与取值必须与前端 TS 类型严格一致。
    /// 任何一侧改了名字而另一侧没跟上，这条测试就会红。
    #[test]
    fn 序列化字段名与前端契约一致() {
        let dir_entry = serde_json::to_value(DirEntry {
            name: "a.md".into(),
            path: "docs/a.md".into(),
            kind: EntryKind::File,
            size: Some(3),
            mtime_ms: Some(1),
        })
        .unwrap();
        assert_eq!(
            keys(&dir_entry),
            vec!["kind", "mtimeMs", "name", "path", "size"]
        );
        assert_eq!(dir_entry["kind"], "file");

        let directory = serde_json::to_value(EntryKind::Directory).unwrap();
        assert_eq!(directory, "directory");

        let content = serde_json::to_value(FileContent {
            path: "a.md".into(),
            text: "x".into(),
            eol: Eol::Crlf,
            encoding: "utf-8".into(),
            mtime_ms: 7,
        })
        .unwrap();
        assert_eq!(
            keys(&content),
            vec!["encoding", "eol", "mtimeMs", "path", "text"]
        );
        assert_eq!(content["eol"], "crlf");

        assert_eq!(serde_json::to_value(Eol::Lf).unwrap(), "lf");

        let change = serde_json::to_value(FileChange {
            root: r"C:\work".into(),
            path: "a.md".into(),
            kind: ChangeKind::Created,
        })
        .unwrap();
        assert_eq!(keys(&change), vec!["kind", "path", "root"]);
        assert_eq!(change["kind"], "created");
        assert_eq!(
            serde_json::to_value(ChangeKind::Modified).unwrap(),
            "modified"
        );
        assert_eq!(
            serde_json::to_value(ChangeKind::Deleted).unwrap(),
            "deleted"
        );

        let info = serde_json::to_value(WorkspaceInfo {
            root: r"C:\work".into(),
            name: "work".into(),
        })
        .unwrap();
        assert_eq!(keys(&info), vec!["name", "root"]);

        let external_file = serde_json::to_value(ExternalPathTarget {
            root: r"C:\work".into(),
            file_path: Some("docs/a.md".into()),
        })
        .unwrap();
        assert_eq!(keys(&external_file), vec!["filePath", "root"]);
        assert_eq!(external_file["filePath"], "docs/a.md");

        let write = serde_json::to_value(WriteResult { mtime_ms: 9 }).unwrap();
        assert_eq!(keys(&write), vec!["mtimeMs"]);

        let error = serde_json::to_value(StorageError::conflict("a.md")).unwrap();
        assert_eq!(keys(&error), vec!["kind", "message", "path"]);
        assert_eq!(error["kind"], "Conflict");
    }

    /// 错误 kind 的取值集合必须覆盖前端定义的全部错误类
    #[test]
    fn 错误_kind_取值与前端错误类一一对应() {
        let kinds = [
            (StorageErrorKind::NotFound, "NotFound"),
            (StorageErrorKind::AlreadyExists, "AlreadyExists"),
            (StorageErrorKind::Conflict, "Conflict"),
            (StorageErrorKind::OutsideWorkspace, "OutsideWorkspace"),
            (StorageErrorKind::WrongKind, "WrongKind"),
            (StorageErrorKind::Io, "Io"),
        ];

        for (kind, expected) in kinds {
            assert_eq!(kind.as_str(), expected);
            assert_eq!(serde_json::to_value(kind).unwrap(), expected);
        }
    }

    /// 事件名不能被无意改动：前端按字符串字面量订阅
    #[test]
    fn 变更事件名固定() {
        assert_eq!(CHANGE_EVENT, "storage://change");
    }
}

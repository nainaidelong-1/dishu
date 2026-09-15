//! 存储层错误类型。
//!
//! `StorageErrorKind` 的序列化名与前端 `src/storage/types.ts` 里的错误类**一一对应**，
//! 前端据 `kind` 字段把后端错误还原成对应的 Error 子类。新增错误类型时两侧必须同步。

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum StorageErrorKind {
    /// 路径不存在
    NotFound,
    /// 路径已存在
    AlreadyExists,
    /// 外部改动冲突（R-12）
    Conflict,
    /// 路径超出工作区范围（NFR-03）
    OutsideWorkspace,
    /// 路径类型不符（目录当文件用，或反之）
    WrongKind,
    /// 其他 IO / 环境问题
    Io,
}

impl StorageErrorKind {
    pub fn as_str(self) -> &'static str {
        match self {
            StorageErrorKind::NotFound => "NotFound",
            StorageErrorKind::AlreadyExists => "AlreadyExists",
            StorageErrorKind::Conflict => "Conflict",
            StorageErrorKind::OutsideWorkspace => "OutsideWorkspace",
            StorageErrorKind::WrongKind => "WrongKind",
            StorageErrorKind::Io => "Io",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageError {
    pub kind: StorageErrorKind,
    /// 出错的工作区相对路径（无法确定时为空串）
    pub path: String,
    /// 面向用户的可读信息（R-31：失败必须给出原因）
    pub message: String,
}

impl StorageError {
    pub fn new(
        kind: StorageErrorKind,
        path: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        Self {
            kind,
            path: path.into(),
            message: message.into(),
        }
    }

    pub fn not_found(path: impl Into<String>) -> Self {
        let path = path.into();
        Self::new(
            StorageErrorKind::NotFound,
            path.clone(),
            format!("路径不存在：{path}"),
        )
    }

    pub fn already_exists(path: impl Into<String>) -> Self {
        let path = path.into();
        Self::new(
            StorageErrorKind::AlreadyExists,
            path.clone(),
            format!("路径已存在：{path}"),
        )
    }

    pub fn conflict(path: impl Into<String>) -> Self {
        let path = path.into();
        Self::new(
            StorageErrorKind::Conflict,
            path.clone(),
            format!("文件已被外部修改，未覆盖：{path}"),
        )
    }

    pub fn outside_workspace(input: &str) -> Self {
        Self::new(
            StorageErrorKind::OutsideWorkspace,
            input.to_string(),
            format!("路径超出工作区范围，已拒绝：{input}"),
        )
    }

    pub fn wrong_kind(path: impl Into<String>, expected: &str) -> Self {
        let path = path.into();
        Self::new(
            StorageErrorKind::WrongKind,
            path.clone(),
            format!("路径类型不符（期望 {expected}）：{path}"),
        )
    }

    pub fn io(path: impl Into<String>, error: impl std::fmt::Display) -> Self {
        Self::new(StorageErrorKind::Io, path, error.to_string())
    }
}

impl std::fmt::Display for StorageError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{}] {}", self.kind.as_str(), self.message)
    }
}

impl std::error::Error for StorageError {}

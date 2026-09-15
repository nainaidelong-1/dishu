//! 路径规范化与工作区边界校验。
//!
//! 这是**安全边界的第一道闸**（NFR-03）：所有来自界面的路径都必须先过这里。
//! 与前端 `src/storage/paths.ts` 保持同一套语义，两侧都有独立测试。

use std::path::{Component, Path, PathBuf};

use super::err::StorageError;

/// 是否形如绝对路径：Windows 盘符（含 `C:foo` 这种盘符相对形式）、UNC、POSIX 根
pub fn is_absolute_like(input: &str) -> bool {
    if input.is_empty() {
        return false;
    }
    let unified = input.replace('\\', "/");
    if unified.starts_with('/') {
        return true;
    }
    let bytes = input.as_bytes();
    bytes.len() >= 2 && bytes[1] == b':' && (bytes[0] as char).is_ascii_alphabetic()
}

/// 规范化工作区相对路径：统一分隔符、去掉空段与 `.`、解析 `..`。
/// `..` 越过根部时拒绝。注意 `...` 不是上级引用，按普通名字处理。
pub fn normalize_rel_path(input: &str) -> Result<String, StorageError> {
    let unified = input.replace('\\', "/");
    let mut segments: Vec<&str> = Vec::new();

    for segment in unified.split('/') {
        match segment {
            "" | "." => continue,
            ".." => {
                if segments.pop().is_none() {
                    return Err(StorageError::outside_workspace(input));
                }
            }
            other => segments.push(other),
        }
    }

    Ok(segments.join("/"))
}

/// 断言路径位于工作区内，返回规范化后的相对路径
pub fn ensure_inside(input: &str) -> Result<String, StorageError> {
    if is_absolute_like(input) {
        return Err(StorageError::outside_workspace(input));
    }
    normalize_rel_path(input)
}

/// 找到路径上「已存在的最深祖先」
fn deepest_existing(path: &Path) -> PathBuf {
    let mut current = path.to_path_buf();
    loop {
        if current.exists() {
            return current;
        }
        match current.parent() {
            Some(parent) if parent != current => current = parent.to_path_buf(),
            _ => return path.to_path_buf(),
        }
    }
}

/// 把工作区相对路径解析为绝对路径，并确保结果确实落在工作区内。
///
/// `canonical_root` 必须是**已 canonicalize** 的工作区根（由 open_workspace 建立）。
/// 校验方式：先做词法检查，再沿着「已存在的最深祖先」canonicalize 一次并比对前缀——
/// 这样即使工作区内存在指向外部的符号链接，也会被拦住。
pub fn resolve(canonical_root: &Path, rel: &str) -> Result<PathBuf, StorageError> {
    let normalized = ensure_inside(rel)?;
    let candidate = if normalized.is_empty() {
        canonical_root.to_path_buf()
    } else {
        canonical_root.join(&normalized)
    };

    let existing = deepest_existing(&candidate);
    let real = std::fs::canonicalize(&existing).map_err(|e| StorageError::io(rel, e))?;
    if !real.starts_with(canonical_root) {
        return Err(StorageError::outside_workspace(rel));
    }

    Ok(candidate)
}

/// 绝对路径转工作区相对路径
pub fn to_rel(canonical_root: &Path, absolute: &Path) -> Result<String, StorageError> {
    let relative = absolute
        .strip_prefix(canonical_root)
        .map_err(|_| StorageError::outside_workspace(&absolute.display().to_string()))?;
    let mut parts: Vec<String> = Vec::new();
    for component in relative.components() {
        if let Component::Normal(part) = component {
            parts.push(part.to_string_lossy().to_string());
        }
    }
    Ok(parts.join("/"))
}

/// 用于界面展示的路径：去掉 Windows canonicalize 产生的 `\\?\` 前缀
pub fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy().to_string();
    match text.strip_prefix(r"\\?\") {
        Some(stripped) => stripped.to_string(),
        None => text,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::err::StorageErrorKind;

    #[test]
    fn is_absolute_like_识别各种绝对形式() {
        assert!(is_absolute_like("C:\\Users\\me"));
        assert!(is_absolute_like("c:/x"));
        assert!(is_absolute_like("C:relative"));
        assert!(is_absolute_like("/etc/passwd"));
        assert!(is_absolute_like("\\\\server\\share"));
        assert!(!is_absolute_like("docs/a.md"));
        assert!(!is_absolute_like(""));
    }

    #[test]
    fn normalize_统一分隔符并去掉冗余段() {
        assert_eq!(normalize_rel_path("docs\\guide\\a.md").unwrap(), "docs/guide/a.md");
        assert_eq!(normalize_rel_path("./docs//a.md").unwrap(), "docs/a.md");
        assert_eq!(normalize_rel_path("").unwrap(), "");
        assert_eq!(normalize_rel_path("./").unwrap(), "");
    }

    #[test]
    fn normalize_解析上级引用() {
        assert_eq!(normalize_rel_path("docs/api/../intro.md").unwrap(), "docs/intro.md");
        assert_eq!(normalize_rel_path("a/..").unwrap(), "");
    }

    #[test]
    fn normalize_拒绝越出根部() {
        for bad in ["..", "../secret", "docs/../../secret"] {
            let err = normalize_rel_path(bad).unwrap_err();
            assert_eq!(err.kind, StorageErrorKind::OutsideWorkspace, "输入：{bad}");
        }
    }

    #[test]
    fn normalize_把三个点当普通名字() {
        assert_eq!(normalize_rel_path(".../a.md").unwrap(), ".../a.md");
    }

    #[test]
    fn ensure_inside_拒绝绝对路径() {
        let err = ensure_inside("C:\\Windows\\System32").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::OutsideWorkspace);
        let err = ensure_inside("/etc/passwd").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::OutsideWorkspace);
        assert_eq!(ensure_inside("./docs/a.md").unwrap(), "docs/a.md");
    }

    #[test]
    fn to_rel_转换并规范化分隔符() {
        let root = Path::new(r"C:\work");
        assert_eq!(to_rel(root, Path::new(r"C:\work\docs\a.md")).unwrap(), "docs/a.md");
        assert_eq!(to_rel(root, Path::new(r"C:\work")).unwrap(), "");
    }

    #[test]
    fn to_rel_拒绝工作区外的绝对路径() {
        let root = Path::new(r"C:\work");
        let err = to_rel(root, Path::new(r"C:\other\a.md")).unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::OutsideWorkspace);
    }

    #[test]
    fn display_path_去掉扩展前缀() {
        assert_eq!(display_path(Path::new(r"\\?\C:\work\a")), r"C:\work\a");
        assert_eq!(display_path(Path::new(r"C:\work\a")), r"C:\work\a");
    }
}

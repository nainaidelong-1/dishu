//! 工作区内图片的自定义协议（R-18）。
//!
//! 为什么需要它：文档里的图片是**工作区相对路径**（`assets/fig1.png`），而界面跑在
//! WebView 的 `http://localhost:1420`（dev）或 `tauri://localhost`（release）——相对路径
//! 会被解析到应用自己的源上，必然加载失败。渲染出的 HTML 又不能带绝对路径
//! （那会让文档内容泄漏本机路径，也绕开了"一切读写以工作区为界"的约定）。
//!
//! 于是注册一个只服务图片的自定义协议：前端把 `assets/fig1.png` 拼成
//! `mdasset://localhost/assets/fig1.png`（Windows 上是 `http://mdasset.localhost/...`），
//! 由后端解析、**做与其它命令同一套边界校验**，再把字节流回给 WebView。
//!
//! 三条自我约束：
//! 1. **只服务图片扩展名**——这是"显示文档里的图片"，不是通用文件服务器；
//! 2. **不接收绝对路径**：请求里的路径必须是工作区相对路径，越界（`..`、符号链接逃逸）一律拒绝；
//! 3. **有大小上限**，避免一个超大文件把内存吃掉。
//!
//! SVG 也放行：它只作为 `<img>` 的源被加载，此时脚本不会执行（浏览器规范如此）。

use tauri::http::{Request, Response, StatusCode};
use tauri::{Manager, UriSchemeContext, UriSchemeResponder};

use crate::storage::{commands::WorkspaceState, paths};

/// 自定义协议名。前端 `storage/tauri.ts` 里有一份对应的 URL 拼装逻辑，两边必须一致。
pub const ASSET_SCHEME: &str = "mdasset";

/// 单个图片的上限（32 MB）。超过就拒绝——正常文档图片不会这么大。
const MAX_ASSET_BYTES: u64 = 32 * 1024 * 1024;

/// 只对图片扩展名放行，并给出 Content-Type。
pub fn content_type_for(rel: &str) -> Option<&'static str> {
    let extension = rel.rsplit('.').next()?;
    // 没有点的情况（extension == rel）也要排除
    if extension.len() == rel.len() {
        return None;
    }
    match extension.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "avif" => Some("image/avif"),
        "bmp" => Some("image/bmp"),
        "ico" => Some("image/x-icon"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}

/// 百分号解码（只处理 `%XX`，不当成表单编码处理 `+`——路径里的 `+` 就是加号）。
pub fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut index = 0;

    while index < bytes.len() {
        if bytes[index] == b'%' {
            if index + 2 >= bytes.len() {
                return None;
            }
            let hex = std::str::from_utf8(&bytes[index + 1..index + 3]).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            index += 3;
        } else {
            out.push(bytes[index]);
            index += 1;
        }
    }

    String::from_utf8(out).ok()
}

/// 从请求 URI 中取出工作区相对路径（去掉前导 `/` 并解码）。
pub fn rel_path_from_request(uri_path: &str) -> Option<String> {
    let trimmed = uri_path.trim_start_matches('/');
    if trimmed.is_empty() {
        return None;
    }
    let decoded = percent_decode(trimmed)?;
    // Windows 上 WebView 可能带回前导 `/C:/...` 这类形态；这里只接受相对路径，
    // 绝对路径交给 paths::ensure_inside 去拒绝，不做任何"聪明"的兼容。
    Some(decoded)
}

/// 从协议 URL 的查询参数中读取已注册的工作区根目录。
pub fn root_from_query(query: Option<&str>) -> Option<String> {
    for pair in query?.split('&') {
        let (key, value) = pair.split_once('=')?;
        if percent_decode(key).as_deref() == Some("root") {
            return percent_decode(value);
        }
    }
    None
}

fn respond_error(responder: UriSchemeResponder, status: StatusCode, message: &str) {
    let body = message.as_bytes().to_vec();
    let response = Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .body(body)
        .expect("构造响应失败");
    responder.respond(response);
}

/// 协议处理函数，在 `lib.rs` 里注册。
pub fn handle(
    context: UriSchemeContext<'_, tauri::Wry>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let Some(rel) = rel_path_from_request(request.uri().path()) else {
        respond_error(responder, StatusCode::BAD_REQUEST, "无效的资源路径");
        return;
    };

    let Some(mime) = content_type_for(&rel) else {
        respond_error(responder, StatusCode::FORBIDDEN, "只允许加载图片资源");
        return;
    };

    let Some(root_arg) = root_from_query(request.uri().query()) else {
        respond_error(responder, StatusCode::BAD_REQUEST, "缺少工作区路径");
        return;
    };

    let root = match context.app_handle().state::<WorkspaceState>().root(&root_arg) {
        Ok(root) => root,
        Err(_) => {
            respond_error(responder, StatusCode::NOT_FOUND, "尚未打开工作区");
            return;
        }
    };

    // 与其它命令同一套边界校验：规范化、越界拒绝、符号链接逃逸检测
    let Ok(absolute) = paths::resolve(&root, &rel) else {
        respond_error(responder, StatusCode::FORBIDDEN, "路径越出了工作区范围");
        return;
    };

    let metadata = match std::fs::metadata(&absolute) {
        Ok(metadata) if metadata.is_file() => metadata,
        _ => {
            respond_error(responder, StatusCode::NOT_FOUND, "资源不存在");
            return;
        }
    };

    if metadata.len() > MAX_ASSET_BYTES {
        respond_error(responder, StatusCode::PAYLOAD_TOO_LARGE, "图片超过大小上限");
        return;
    }

    match std::fs::read(&absolute) {
        Ok(bytes) => {
            let response = Response::builder()
                .status(StatusCode::OK)
                .header("Content-Type", mime)
                .header("Cache-Control", "no-cache")
                .body(bytes)
                .expect("构造响应失败");
            responder.respond(response);
        }
        Err(_) => respond_error(responder, StatusCode::INTERNAL_SERVER_ERROR, "读取失败"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 只放行图片扩展名() {
        assert_eq!(content_type_for("a/b.png"), Some("image/png"));
        assert_eq!(content_type_for("fig.JPG"), Some("image/jpeg"));
        assert_eq!(content_type_for("x.jpeg"), Some("image/jpeg"));
        assert_eq!(content_type_for("i.svg"), Some("image/svg+xml"));

        assert_eq!(content_type_for("notes.md"), None);
        assert_eq!(content_type_for("script.js"), None);
        assert_eq!(content_type_for("noextension"), None);
        assert_eq!(content_type_for("a.png.js"), None);
        // 伪装成图片的可执行后缀不放行
        assert_eq!(content_type_for("evil.png.exe"), None);
    }

    #[test]
    fn 百分号解码_保留加号与斜杠() {
        assert_eq!(percent_decode("a%20b.png").as_deref(), Some("a b.png"));
        assert_eq!(percent_decode("%E5%9B%BE%E7%89%87.png").as_deref(), Some("图片.png"));
        assert_eq!(percent_decode("a+b/c.png").as_deref(), Some("a+b/c.png"));
        // 不完整的转义序列判为非法，而不是猜
        assert_eq!(percent_decode("bad%2"), None);
        assert_eq!(percent_decode("bad%zz"), None);
    }

    #[test]
    fn 请求路径必须是非空的相对路径() {
        assert_eq!(rel_path_from_request("/assets/a.png").as_deref(), Some("assets/a.png"));
        assert_eq!(rel_path_from_request("/图%20片.png").as_deref(), Some("图 片.png"));
        assert_eq!(rel_path_from_request("/"), None);
        assert_eq!(rel_path_from_request(""), None);
    }

    #[test]
    fn 查询参数按百分号编码解析工作区根() {
        assert_eq!(root_from_query(Some("root=D%3A%5Cdocs")), Some("D:\\docs".into()));
        assert_eq!(root_from_query(Some("other=x&root=%2Fhome%2Fme")), Some("/home/me".into()));
        assert_eq!(root_from_query(None), None);
        assert_eq!(root_from_query(Some("other=x")), None);
    }

    #[test]
    fn 越界路径交给边界校验拒绝() {
        // 这里只验证"能取出路径"，拒绝与否由 paths::resolve 决定（它已有独立测试）
        assert_eq!(rel_path_from_request("/../../etc/passwd").as_deref(), Some("../../etc/passwd"));
        assert!(paths::ensure_inside("../../etc/passwd").is_err());
    }
}

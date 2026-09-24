//! 文本解码、编码与行尾处理（R-14）。
//!
//! 策略：
//! - 读取时探测编码（UTF-8 / UTF-16 带 BOM / GBK 兜底），正文统一为 LF 便于编辑，行尾风格单独记录；
//! - 写回时按原风格与原编码还原，**不擅自把 GBK 文件变成 UTF-8**；
//! - 若内容无法用目标编码表示（例如 GBK 文件里出现了 emoji），明确报错而不是静默替换成问号。

use encoding_rs::{Encoding, GBK, UTF_8};
use serde::{Deserialize, Serialize};

use super::err::StorageError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Eol {
    Lf,
    Crlf,
}

/// 解码结果
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Decoded {
    /// 正文，统一为 LF
    pub text: String,
    /// 原文件的行尾风格
    pub eol: Eol,
    /// 探测到的编码名（小写），例如 `utf-8` / `gbk`
    pub encoding: String,
}

/// 判定行尾风格：以第一个换行为准；没有任何换行时按 LF 处理
pub fn detect_eol(text: &str) -> Eol {
    match text.find('\n') {
        Some(index) if index > 0 && text.as_bytes()[index - 1] == b'\r' => Eol::Crlf,
        _ => Eol::Lf,
    }
}

/// 统一为 LF
pub fn to_lf(text: &str) -> String {
    text.replace("\r\n", "\n")
}

/// 按指定风格还原行尾
pub fn apply_eol(text: &str, eol: Eol) -> String {
    let lf = to_lf(text);
    match eol {
        Eol::Lf => lf,
        Eol::Crlf => lf.replace('\n', "\r\n"),
    }
}

/// 探测编码并解码。优先 BOM，其次尝试 UTF-8，最后按 GBK 兜底（中文环境常见）。
pub fn decode(bytes: &[u8]) -> Decoded {
    if bytes.starts_with(b"\xEF\xBB\xBF") {
        let (cow, _, _) = UTF_8.decode(&bytes[3..]);
        return Decoded {
            text: to_lf(&cow),
            eol: detect_eol(&cow),
            encoding: "utf-8-bom".to_string(),
        };
    }

    let (cow, encoding) = if let Some((bom_encoding, bom_length)) = Encoding::for_bom(bytes) {
        let (cow, _, _) = bom_encoding.decode(&bytes[bom_length..]);
        (cow, bom_encoding)
    } else if let Ok(text) = std::str::from_utf8(bytes) {
        return Decoded {
            text: to_lf(text),
            eol: detect_eol(text),
            encoding: "utf-8".to_string(),
        };
    } else {
        let (cow, _, _) = GBK.decode(bytes);
        (cow, GBK)
    };

    Decoded {
        text: to_lf(&cow),
        eol: detect_eol(&cow),
        encoding: encoding.name().to_ascii_lowercase(),
    }
}

/// 按指定编码与行尾风格编码为字节
pub fn encode(text: &str, eol: Eol, encoding: &str) -> Result<Vec<u8>, StorageError> {
    let eol_text = apply_eol(text, eol);
    if encoding.eq_ignore_ascii_case("utf-16le") || encoding.eq_ignore_ascii_case("utf-16be") {
        let little_endian = encoding.eq_ignore_ascii_case("utf-16le");
        let mut bytes = if little_endian {
            vec![0xFF, 0xFE]
        } else {
            vec![0xFE, 0xFF]
        };
        for unit in eol_text.encode_utf16() {
            let encoded = if little_endian {
                unit.to_le_bytes()
            } else {
                unit.to_be_bytes()
            };
            bytes.extend_from_slice(&encoded);
        }
        return Ok(bytes);
    }

    if encoding.eq_ignore_ascii_case("utf-8-bom") {
        let (encoded, _, had_errors) = UTF_8.encode(&eol_text);
        if had_errors {
            return Err(StorageError::io("", "文本无法编码为 UTF-8"));
        }
        let mut bytes = Vec::with_capacity(encoded.len() + 3);
        bytes.extend_from_slice(b"\xEF\xBB\xBF");
        bytes.extend_from_slice(&encoded);
        return Ok(bytes);
    }

    let encoder = Encoding::for_label(encoding.as_bytes()).unwrap_or(UTF_8);
    let (bytes, _, had_errors) = encoder.encode(&eol_text);

    if had_errors {
        return Err(StorageError::io(
            "",
            format!(
                "内容包含 {} 无法表示的字符，请先另存为 UTF-8 再编辑",
                encoder.name()
            ),
        ));
    }

    Ok(bytes.into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::err::StorageErrorKind;

    #[test]
    fn detect_eol_以第一个换行为准() {
        assert_eq!(detect_eol("a\r\nb"), Eol::Crlf);
        assert_eq!(detect_eol("a\nb"), Eol::Lf);
        assert_eq!(detect_eol("a\r\nb\nc"), Eol::Crlf);
        assert_eq!(detect_eol("a\nb\r\nc"), Eol::Lf);
    }

    #[test]
    fn detect_eol_无换行时按_lf() {
        assert_eq!(detect_eol("单行文本"), Eol::Lf);
        assert_eq!(detect_eol(""), Eol::Lf);
    }

    #[test]
    fn apply_eol_往返一致() {
        let original = "a\r\nb\r\n";
        assert_eq!(apply_eol(&to_lf(original), Eol::Crlf), original);
        assert_eq!(apply_eol("a\nb", Eol::Crlf), "a\r\nb");
        assert_eq!(apply_eol("a\r\nb", Eol::Lf), "a\nb");
    }

    #[test]
    fn decode_无_bom_的的_utf8() {
        let decoded = decode("中文 abc".as_bytes());
        assert_eq!(decoded.text, "中文 abc");
        assert_eq!(decoded.encoding, "utf-8");
        assert_eq!(decoded.eol, Eol::Lf);
    }

    #[test]
    fn decode_识别并剥离_utf8_bom() {
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice("标题".as_bytes());
        let decoded = decode(&bytes);
        assert_eq!(decoded.text, "标题");
        assert_eq!(decoded.encoding, "utf-8-bom");
    }

    #[test]
    fn utf8_bom_编码在写入后仍被识别并保留() {
        let bytes = encode("中文\na", Eol::Lf, "utf-8-bom").unwrap();
        assert!(bytes.starts_with(b"\xEF\xBB\xBF"));
        let decoded = decode(&bytes);
        assert_eq!(decoded.text, "中文\na");
        assert_eq!(decoded.encoding, "utf-8-bom");
    }

    #[test]
    fn decode_识别_crlf() {
        assert_eq!(decode(b"a\r\nb").eol, Eol::Crlf);
        assert_eq!(decode(b"a\r\nb").text, "a\nb");
    }

    #[test]
    fn decode_gbk_兜底() {
        let (gbk_bytes, _, _) = GBK.encode("中文测试");
        let decoded = decode(&gbk_bytes);
        assert_eq!(decoded.text, "中文测试");
        assert_eq!(decoded.encoding, "gbk");
    }

    #[test]
    fn decode_识别_utf16le_bom() {
        // 手工拼字节：encoding_rs 的 encode() 对 UTF-16 会自带 BOM，
        // 直接用它再补 BOM 会得到两个 BOM，测不出真实场景。
        let with_bom = vec![0xFF, 0xFE, b'h', 0x00, b'i', 0x00];
        let decoded = decode(&with_bom);
        assert_eq!(decoded.text, "hi");
        assert_eq!(decoded.encoding, "utf-16le");
    }

    #[test]
    fn utf16le_编码与解码往返保留编码() {
        let bytes = encode("hi", Eol::Lf, "utf-16le").unwrap();
        assert!(bytes.starts_with(b"\xFF\xFE"));
        let decoded = decode(&bytes);
        assert_eq!(decoded.text, "hi");
        assert_eq!(decoded.encoding, "utf-16le");
    }

    #[test]
    fn utf16be_编码与解码往返保留编码() {
        let bytes = encode("hi", Eol::Lf, "utf-16be").unwrap();
        assert!(bytes.starts_with(b"\xFE\xFF"));
        let decoded = decode(&bytes);
        assert_eq!(decoded.text, "hi");
        assert_eq!(decoded.encoding, "utf-16be");
    }

    #[test]
    fn encode_按原编码与行尾还原() {
        let bytes = encode("a\nb", Eol::Crlf, "utf-8").unwrap();
        assert_eq!(bytes, b"a\r\nb");
    }

    #[test]
    fn encode_gbk_往返一致() {
        let (gbk_bytes, _, _) = GBK.encode("中文测试");
        let decoded = decode(&gbk_bytes);
        let re_encoded = encode(&decoded.text, decoded.eol, &decoded.encoding).unwrap();
        assert_eq!(re_encoded, gbk_bytes.to_vec());
    }

    #[test]
    fn encode_遇到无法表示的字符时报错而不是静默替换() {
        let err = encode("emoji 🚀", Eol::Lf, "gbk").unwrap_err();
        assert_eq!(err.kind, StorageErrorKind::Io);
        assert!(err.message.contains("GBK"), "实际信息：{}", err.message);
    }
}

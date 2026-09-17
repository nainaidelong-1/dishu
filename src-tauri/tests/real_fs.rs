//! 真实文件系统上的存储层集成测试。
//!
//! 为什么单独有这一层：`storage/mod.rs` 里的契约测试跑在临时目录里但偏"函数级"，
//! 而**主链路一直只在内存替身（前端）与单元测试上验证过**——真实磁盘的行为差异
//! （路径分隔符、原子替换的中间态、回收站、mtime 精度、CRLF 保留）恰恰是最容易出问题的地方。
//! 这里直接调用 `storage::fsops` 的实现（它们只依赖 root 路径，不需要起 Tauri 应用），
//! 在一个**真实临时目录**上把整套命令跑一遍。
//!
//! 清理策略：每个用例自己创建一个唯一命名的临时目录，结束时删掉**它自己创建的那个**
//! （不是共享目录，更不是用户目录）。

use std::fs;
use std::path::{Path, PathBuf};

use mdreader_lib::storage::err::StorageErrorKind;
use mdreader_lib::storage::{fsops, paths, text::Eol};

/// 建一个唯一的真实临时目录
fn temp_workspace(tag: &str) -> PathBuf {
    let base = std::env::temp_dir().join(format!(
        "mdreader-it-{tag}-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("系统时间异常")
            .as_millis()
    ));
    fs::create_dir_all(&base).expect("创建临时工作区失败");
    fs::canonicalize(&base).expect("规范化解临时路径失败")
}

fn cleanup(root: &Path) {
    let _ = fs::remove_dir_all(root);
}

/// 在工作区里铺一份最小内容
fn seed(root: &Path) {
    fs::create_dir_all(root.join("docs")).expect("建目录失败");
    fs::write(root.join("README.md"), "# 真实工作区\n").expect("写 README 失败");
    fs::write(root.join("docs/guide.md"), "# 指南\n\n正文\n").expect("写指南失败");
    fs::write(root.join("notes.txt"), "纯文本\n").expect("写 txt 失败");
}

#[test]
fn 列目录_读文件_在真实磁盘上可用() {
    let root = temp_workspace("list");
    seed(&root);

    let entries = fsops::list_directory(&root, "").expect("列根目录失败");
    let names: Vec<&str> = entries.iter().map(|entry| entry.name.as_str()).collect();
    assert!(names.contains(&"README.md"));
    assert!(names.contains(&"docs"));
    assert!(names.contains(&"notes.txt"), "非 md 文件也要能列出来（过滤是前端的事）");

    // 子目录
    let docs = fsops::list_directory(&root, "docs").expect("列 docs 失败");
    assert_eq!(docs.len(), 1);
    assert_eq!(docs[0].name, "guide.md");

    let content = fsops::read_file(&root, "docs/guide.md").expect("读文件失败");
    assert!(content.text.contains("正文"));
    assert_eq!(content.encoding.to_lowercase(), "utf-8");

    cleanup(&root);
}

#[test]
fn 写入是原子的_且不留下临时文件() {
    let root = temp_workspace("write");
    seed(&root);

    let before = fsops::read_file(&root, "README.md").expect("读失败");
    let written = fsops::write_file(
        &root,
        "README.md",
        "# 改写后的内容\n",
        Some(before.eol),
        Some(&before.encoding),
        Some(before.mtime_ms),
    )
    .expect("写入失败");

    // 磁盘上确实是新内容
    let on_disk = fs::read_to_string(root.join("README.md")).expect("读磁盘失败");
    assert_eq!(on_disk, "# 改写后的内容\n");

    // 原子写是"写临时文件再替换"：目录里不能残留任何中间文件
    let leftovers: Vec<String> = fs::read_dir(&root)
        .expect("读目录失败")
        .filter_map(|item| item.ok())
        .map(|item| item.file_name().to_string_lossy().to_string())
        .filter(|name| name != "README.md" && name != "docs" && name != "notes.txt")
        .collect();
    assert!(leftovers.is_empty(), "残留了临时文件：{leftovers:?}");

    // mtime 应当推进（前端用它做冲突检测）
    assert!(written >= before.mtime_ms, "写入后 mtime 应当推进");

    cleanup(&root);
}

#[test]
fn 带着过期_mtime_写入会被判定为冲突() {
    let root = temp_workspace("conflict");
    seed(&root);

    let stale = fsops::read_file(&root, "README.md").expect("读失败");
    // 模拟"另一个程序刚改过磁盘"
    std::thread::sleep(std::time::Duration::from_millis(20));
    fs::write(root.join("README.md"), "# 别人改的\n").expect("外部写失败");

    let result = fsops::write_file(
        &root,
        "README.md",
        "# 我要写的内容\n",
        Some(stale.eol),
        Some(&stale.encoding),
        Some(stale.mtime_ms),
    );

    match result {
        Err(error) => assert_eq!(error.kind, StorageErrorKind::Conflict),
        Ok(_) => panic!("过期 mtime 竟然写成功了，冲突检测失效"),
    }
    // 冲突时不能破坏磁盘上的内容
    assert_eq!(
        fs::read_to_string(root.join("README.md")).expect("读失败"),
        "# 别人改的\n"
    );

    cleanup(&root);
}

#[test]
fn 新建_重命名_在真实磁盘上生效() {
    let root = temp_workspace("crud");
    seed(&root);

    fsops::create_file(&root, "docs/new.md", "# 新建\n").expect("新建文件失败");
    assert!(root.join("docs/new.md").is_file());

    // 重复新建要报"已存在"，而不是静默覆盖
    let dup = fsops::create_file(&root, "docs/new.md", "x");
    assert!(dup.is_err(), "重复新建应当失败");

    fsops::create_directory(&root, "docs/assets").expect("新建目录失败");
    assert!(root.join("docs/assets").is_dir());

    // 文件改名
    fsops::rename(&root, "docs/new.md", "docs/renamed.md").expect("改名失败");
    assert!(root.join("docs/renamed.md").is_file());
    assert!(!root.join("docs/new.md").exists());

    // 目录改名（子项跟着走）
    fsops::rename(&root, "docs", "handbook").expect("目录改名失败");
    assert!(root.join("handbook/renamed.md").is_file());
    assert!(!root.join("docs").exists());

    cleanup(&root);
}

#[test]
fn 删除走回收站_原路径消失() {
    let root = temp_workspace("remove");
    seed(&root);

    let target = root.join("docs/guide.md");
    assert!(target.is_file());

    fsops::remove(&root, "docs/guide.md").expect("删除失败");
    assert!(!target.exists(), "删除后原路径不应还存在");

    // 同目录的其它文件不受影响
    assert!(root.join("README.md").is_file());

    // 目录也能整个删掉
    fsops::remove(&root, "docs").expect("删除目录失败");
    assert!(!root.join("docs").exists());

    cleanup(&root);
}

#[test]
fn 越界路径一律拒绝() {
    let root = temp_workspace("escape");
    seed(&root);

    for bad in ["../evil.txt", "docs/../../evil.txt", "..\\evil.txt"] {
        assert!(
            fsops::create_file(&root, bad, "x").is_err(),
            "{bad} 竟然被允许写入"
        );
        assert!(fsops::read_file(&root, bad).is_err(), "{bad} 竟然被允许读取");
    }

    // 工作区根目录不能被删除
    assert!(fsops::remove(&root, "").is_err());

    cleanup(&root);
}

#[test]
fn CRLF_与编码在真实磁盘上被保留() {
    let root = temp_workspace("eol");
    seed(&root);

    // 造一个 CRLF 文件
    fs::write(root.join("crlf.md"), "# 标题\r\n\r\n正文\r\n").expect("写 CRLF 失败");

    let content = fsops::read_file(&root, "crlf.md").expect("读失败");
    assert_eq!(content.eol, Eol::Crlf, "应当识别出 CRLF");
    assert!(!content.text.contains('\r'), "读进来的正文应当已归一为 LF");

    // 原样写回：磁盘上仍是 CRLF
    fsops::write_file(
        &root,
        "crlf.md",
        "# 标题\n\n改过的正文\n",
        Some(Eol::Crlf),
        Some(&content.encoding),
        Some(content.mtime_ms),
    )
    .expect("写失败");

    let raw = fs::read(root.join("crlf.md")).expect("读原始字节失败");
    let raw_text = String::from_utf8_lossy(&raw);
    assert!(raw_text.contains("\r\n"), "行尾风格应当保持 CRLF");

    cleanup(&root);
}

#[test]
fn 图片资源的边界校验与扩展名白名单() {
    let root = temp_workspace("assets");
    seed(&root);
    fs::write(root.join("assets.png"), b"\x89PNG\r\n\x1a\n").expect("写图片失败");
    fs::write(root.join("script.js"), b"alert(1)").expect("写脚本失败");

    // 协议处理函数用的就是 paths::resolve + 扩展名白名单
    assert!(paths::resolve(&root, "assets.png").is_ok());
    assert!(mdreader_lib::assets::content_type_for("assets.png").is_some());
    assert!(
        mdreader_lib::assets::content_type_for("script.js").is_none(),
        "非图片扩展名不能放行"
    );
    assert!(
        paths::resolve(&root, "../secret.png").is_err(),
        "越界图片路径必须拒绝"
    );

    cleanup(&root);
}

#[test]
fn 不存在的工作区不会被静默接受() {
    assert!(fsops::list_directory(Path::new("Z:\\definitely-not-here"), "").is_err());
    assert!(!path_exists_ok(Path::new("Z:\\definitely-not-here")));
}

fn path_exists_ok(path: &Path) -> bool {
    path.exists()
}

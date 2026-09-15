/**
 * 预览区里链接的处理（R-19）。
 *
 * 关键约束：**绝不能让 webview 自己导航走**。预览里的 `<a href>` 若被默认处理，
 * 整个应用界面会被目标页面替换掉——应用"消失"了，用户只能重开。
 * 因此所有点击都先 `preventDefault`，再按类型分派。
 *
 * 四类：
 *   `#anchor`          页内跳转（由调用方滚动到目标）
 *   http/https/mailto  交给系统默认浏览器（走 opener 插件，浏览器预览模式下退回 `window.open`）
 *   相对路径           指向工作区内其他文件 → 交给上层在当前工作区里打开（R-19）
 *   其它               暂不支持，明确拒绝而不是假装成功
 */

/** 允许交给系统浏览器的协议 */
const EXTERNAL_PATTERN = /^(https?:\/\/|mailto:)/i;

/** 显式写了协议（任何协议，用于识别"这不是相对路径"） */
const HAS_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;

export type LinkKind = "anchor" | "external" | "relative" | "unsupported";

/**
 * 判断链接该怎么处理。
 *
 * **不要把相对路径丢给 `new URL(href, base)` 来判断**：那样 `docs/a.md` 会借用基准地址的协议
 * 变成 `http://.../docs/a.md`，协议是 http，于是被误判成"外部链接"。
 * 一旦误判成 external，点击工作区内的相对链接就会把整个应用界面导航走——这是本模块最危险的失误。
 * 所以这里按"显式写了什么协议"分类，其余一律按工作区内相对路径处理。
 */
export function classifyLink(href: string): LinkKind {
  const trimmed = href.trim();
  if (trimmed === "") return "unsupported";
  if (trimmed.startsWith("#")) return "anchor";
  if (EXTERNAL_PATTERN.test(trimmed)) return "external";
  // 显式协议但不在白名单（javascript: / data: / file: …），以及协议相对写法（//host）
  if (HAS_SCHEME_PATTERN.test(trimmed) || trimmed.startsWith("//")) return "unsupported";
  return "relative";
}

/** 只有显式写了协议、且协议可安全交给系统的链接才放行 */
export function isExternalUrl(url: string): boolean {
  return EXTERNAL_PATTERN.test(url.trim());
}

/**
 * 交给系统默认程序打开（浏览器 / 邮件客户端）。
 *
 * 先试 Tauri 的 opener 插件（真正的"交给系统"）；在浏览器预览模式下该插件不可用，
 * 退回 `window.open`，保证开发与测试环境行为可预期。
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  if (!isExternalUrl(url)) return false;

  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
    return true;
  } catch {
    const opened = window.open(url, "_blank", "noopener,noreferrer");
    return opened !== null;
  }
}

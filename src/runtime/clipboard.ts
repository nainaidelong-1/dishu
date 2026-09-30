/** Confirm actual writes, including rejected clipboard permissions in WebView2. */
export async function copyText(text: string, onNotice?: (message: string) => void, success = "已复制"): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("当前无法访问剪贴板");
    await navigator.clipboard.writeText(text);
    onNotice?.(success);
    return true;
  } catch (error) {
    const reason = error !== null && typeof error === "object" && "name" in error && error.name === "NotAllowedError"
      ? "剪贴板访问被拒绝" : "未能写入剪贴板";
    onNotice?.(`复制失败：${reason}，请重试或选中文字按 Ctrl+C`);
    return false;
  }
}

export function fullDocumentPath(root: string, path: string): string {
  const base = root.replace(/[\\/]+$/, "");
  return /^[a-z]:[\\/]|^\\\\/i.test(root)
    ? `${base}\\${path}`.replace(/\//g, "\\")
    : `${base}/${path}`;
}

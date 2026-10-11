import { describe, expect, it } from "vitest";
import { APP_LOGO, APP_NAME } from "./brand";
import logo from "../public/dishu.svg?raw";
import config from "../src-tauri/tauri.conf.json";
import html from "../index.html?raw";
import copyRelease from "../scripts/copy-release-exe.mjs?raw";
import { SETTINGS_KEY } from "./settings/settings";
import { DOCUMENT_LAYOUT_KEY } from "./workspace/documentTabs";
import { ARCHIVE_DATABASE } from "./workspace/documentArchive";

describe("地书 branding", () => {
  it("aligns the public name, native windows, release binary and favicon", () => {
    expect(APP_NAME).toBe("地书");
    expect(config.productName).toBe(APP_NAME);
    expect(config.bundle.publisher).toBe(APP_NAME);
    expect(config.bundle.windows.nsis.installerIcon).toBe("icons/icon.ico");
    expect(config.bundle.windows.nsis.uninstallerIcon).toBe("icons/icon.ico");
    expect(config.mainBinaryName).toBe(APP_NAME);
    expect(config.app.windows[0].title).toBe(APP_NAME);
    expect(html).toContain("地书 · Markdown 阅读与编辑");
    expect(html).toContain(`href="${APP_LOGO}"`);
    expect(copyRelease).toContain('"地书.exe"');
  });
  it("keeps existing data identity and settings during the rename", () => {
    expect(config.identifier).toBe("com.mdreader.app");
    expect(SETTINGS_KEY).toBe("mdreader.settings.v1");
    expect(DOCUMENT_LAYOUT_KEY).toBe("mdreader.documents.v1");
    expect(ARCHIVE_DATABASE).toBe("mdreader.document-archive.v1");
  });
  it("provides a scalable, self-contained book and earth logo", () => {
    const xml = new DOMParser().parseFromString(logo, "image/svg+xml");
    expect(xml.querySelector("parsererror")).toBeNull();
    expect(xml.documentElement.getAttribute("viewBox")).toBe("0 0 256 256");
    expect(xml.querySelectorAll("path").length).toBeGreaterThanOrEqual(4);
    expect(xml.querySelectorAll("script, foreignObject, image")).toHaveLength(0);
    expect(logo).toContain("地书");
  });
  it("uses the approved F mountain, river and terraced-page design", () => {
    const xml = new DOMParser().parseFromString(logo, "image/svg+xml");
    expect(xml.querySelector("title")?.textContent).toContain("山河成卷");
    expect(xml.querySelector("desc")?.textContent).toContain("把论文写在祖国大地上");
    expect(xml.querySelector("#page-left")).not.toBeNull();
    expect(xml.querySelector("#page-river")).not.toBeNull();
    expect(xml.querySelectorAll('[id^="terrace-"]')).toHaveLength(4);
    expect(xml.querySelector("rect")?.getAttribute("fill")).toBe("#0F514B");
    expect(xml.querySelector("g")?.getAttribute("fill")).toBe("#FFF9EC");
    expect(xml.querySelectorAll("linearGradient, radialGradient, text")).toHaveLength(0);
  });
});

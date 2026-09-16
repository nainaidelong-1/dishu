/**
 * 预览面板测试。
 *
 * 这一组直接对着"用户看到什么"断言：标题是不是 `<h1>`、列表有没有 `<ul>`、
 * 代码块有没有高亮——也就是"打开 md 像记事本"这个问题的反面。
 *
 * 另有两类不可省的用例：
 *   - **点击链接不能让 webview 导航走**（预览区最容易踩的坑）；
 *   - **注入内容不能落到 DOM 里**（R-20，与渲染管线测试形成两层防线）。
 */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreviewPane } from "./PreviewPane";

const { openUrlMock } = vi.hoisted(() => ({ openUrlMock: vi.fn() }));

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: openUrlMock }));

/** jsdom 没有实现 scrollIntoView */
let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  openUrlMock.mockReset();
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as typeof Element.prototype.scrollIntoView;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("PreviewPane · 渲染", () => {
  it("标题渲染为 h1/h2 而不是普通文字", () => {
    render(<PreviewPane markdown={"# 一级标题\n\n## 二级标题"} debounceMs={0} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("一级标题");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("二级标题");
  });

  it("无序列表渲染为列表项", () => {
    render(<PreviewPane markdown={"- 一\n- 二\n- 三"} debounceMs={0} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("代码块渲染为 pre/code 并带语言类名", () => {
    const { container } = render(
      <PreviewPane markdown={"```ts\nconst a = 1;\n```"} debounceMs={0} />,
    );
    const code = container.querySelector("pre code");
    expect(code).not.toBeNull();
    expect(code?.className).toContain("language-ts");
  });

  it("链接渲染为可点击的 a，且带 title", () => {
    render(<PreviewPane markdown={'[例子](https://example.com "说明")'} debounceMs={0} />);
    const link = screen.getByRole("link", { name: "例子" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("title", "说明");
  });

  it("表格渲染为 table（外层带滚动容器）", () => {
    const { container } = render(
      <PreviewPane markdown={"| a | b |\n|---|---|\n| 1 | 2 |"} debounceMs={0} />,
    );
    expect(container.querySelector(".table-scroll table")).not.toBeNull();
    expect(screen.getByRole("columnheader", { name: "a" })).toBeInTheDocument();
  });

  it("空文件给出提示而不是空白", () => {
    render(<PreviewPane markdown="" debounceMs={0} />);
    expect(screen.getByText("这个文件是空的。")).toBeInTheDocument();
  });

  it("注入内容不会进入 DOM（R-20 的第二层防线）", () => {
    const { container } = render(
      <PreviewPane
        markdown={'<script>window.__pwned = true</script>\n\n<img src=x onerror="window.__pwned = true">'}
        debounceMs={0}
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.innerHTML).not.toContain("onerror");
    expect((window as unknown as Record<string, unknown>).__pwned).toBeUndefined();
  });
});

describe("PreviewPane · 链接点击", () => {
  it("页内锚点滚动到对应标题，不让页面导航", () => {
    render(<PreviewPane markdown={"## 用法\n\n[跳过去](#用法)"} debounceMs={0} />);

    const link = screen.getByRole("link", { name: "跳过去" });
    fireEvent.click(link);

    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("找不到的锚点只提示，不抛错", () => {
    const onNotice = vi.fn();
    render(<PreviewPane markdown={"[断链](#不存在)"} debounceMs={0} onNotice={onNotice} />);

    fireEvent.click(screen.getByRole("link", { name: "断链" }));
    expect(onNotice).toHaveBeenCalledWith("找不到锚点：#不存在");
  });

  it("外部链接交给系统浏览器打开", async () => {
    openUrlMock.mockResolvedValue(undefined);
    render(<PreviewPane markdown={"[外链](https://example.com)"} debounceMs={0} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: "外链" }));
    });
    expect(openUrlMock).toHaveBeenCalledWith("https://example.com");
  });

  it("相对链接交给上层在工作区内打开（R-19），不让页面导航", () => {
    const onOpenRelative = vi.fn();
    render(
      <PreviewPane
        markdown={"[另一个文件](docs/guide.md)"}
        debounceMs={0}
        onOpenRelative={onOpenRelative}
      />,
    );

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(screen.getByRole("link", { name: "另一个文件" }), event);

    expect(onOpenRelative).toHaveBeenCalledWith("docs/guide.md");
    expect(event.defaultPrevented).toBe(true);
  });

  it("没有传 onOpenRelative 时，相对链接安全地什么都不做", () => {
    render(<PreviewPane markdown={"[另一个文件](docs/guide.md)"} debounceMs={0} />);

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(screen.getByRole("link", { name: "另一个文件" }), event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("所有链接点击都被 preventDefault —— 不能让 webview 自己导航走", () => {
    render(<PreviewPane markdown={"[外链](https://example.com)"} debounceMs={0} />);
    const link = screen.getByRole("link", { name: "外链" });

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("PreviewPane · 防抖（R-21）", () => {
  it("首帧立刻显示内容，不空一帧", () => {
    render(<PreviewPane markdown={"# 立刻显示"} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("立刻显示");
  });

  it("连续输入期间不重算，停止后才更新", () => {
    vi.useFakeTimers();
    const { rerender } = render(<PreviewPane markdown={"# 旧"} debounceMs={120} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("旧");

    rerender(<PreviewPane markdown={"# 新"} debounceMs={120} />);
    expect(screen.getByRole("heading", { level: 1 }), "刚变化时不该重算").toHaveTextContent("旧");

    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("新");
  });
});

describe("工作区图片（R-18）", () => {
  it("相对路径图片被替换成解析出的 URL，并用上 alt", () => {
    render(
      <PreviewPane
        markdown="![示意图](assets/a.png)"
        debounceMs={0}
        imageSrc={(src) => (src === "assets/a.png" ? "mdasset://localhost/assets/a.png" : null)}
      />,
    );

    const image = screen.getByAltText("示意图") as HTMLImageElement;
    expect(image.getAttribute("src")).toBe("mdasset://localhost/assets/a.png");
  });

  it("加载失败时换成可读占位，并说明是哪张图", () => {
    render(<PreviewPane markdown="![示意图](assets/missing.png)" debounceMs={0} />);

    const image = screen.getByAltText("示意图");
    // jsdom 不会真的加载图片，手动触发一次 error 事件（capture 阶段能收到）
    image.dispatchEvent(new Event("error"));

    const placeholder = document.querySelector(".md-image-missing");
    expect(placeholder).not.toBeNull();
    expect(placeholder?.textContent).toContain("图片无法加载");
    expect(placeholder?.textContent).toContain("assets/missing.png");
    expect(document.querySelector("img")).toBeNull();
  });

  it("点击图片打开放大层，点击任意处关闭（R-18）", () => {
    render(
      <PreviewPane
        markdown="![示意图](assets/a.png)"
        debounceMs={0}
        imageSrc={() => "data:image/png;base64,AAAA"}
      />,
    );

    fireEvent.click(screen.getByAltText("示意图"));
    const lightbox = screen.getByTestId("image-lightbox");
    expect(lightbox).toBeInTheDocument();

    fireEvent.click(lightbox);
    expect(screen.queryByTestId("image-lightbox")).toBeNull();
  });

  it("按 Esc 关闭放大层（R-18）", () => {
    render(
      <PreviewPane
        markdown="![示意图](assets/a.png)"
        debounceMs={0}
        imageSrc={() => "data:image/png;base64,AAAA"}
      />,
    );

    fireEvent.click(screen.getByAltText("示意图"));
    expect(screen.getByTestId("image-lightbox")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("image-lightbox")).toBeNull();
  });

  it("点击普通文本不会误开放大层", () => {
    render(<PreviewPane markdown="只有文字" debounceMs={0} />);

    fireEvent.click(screen.getByText("只有文字"));
    expect(screen.queryByTestId("image-lightbox")).toBeNull();
  });
});

/**
 * 应用外壳：装配运行环境、工作区状态与三个界面区块。
 *
 * 这一层刻意保持"薄"——业务逻辑都在 `useWorkspace`，因此界面测试可以只替换环境
 * （注入内存 provider）就能驱动完整主链路，不需要原生层。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import "./App.css";
import { QuickOpen, indexFiles } from "./components/QuickOpen";
import { EditorPane, type ViewMode } from "./components/EditorPane";
import { FileTree, type TreeEdit } from "./components/FileTree";
import { Outline, type HeadingInfo } from "./components/Outline";
import { SettingsPopover } from "./components/SettingsPopover";
import { StatusBar } from "./components/StatusBar";
import { createEnvironment } from "./storage/environment";
import { dirnameOf, isMarkdownPath, joinRelPath } from "./storage/paths";
import { resolveAnchor } from "./markdown/render";
import type { CaretPosition } from "./workspace/caret";
import { useConfirmPrompt } from "./components/ConfirmDialog";
import { ResizeHandle } from "./components/ResizeHandle";
import { DISCARD_MESSAGE } from "./workspace/confirm";
import { useCloseGuard } from "./workspace/useCloseGuard";
import { useWorkspace } from "./workspace/useWorkspace";
import { useSettings } from "./settings/useSettings";
import { subscribeToDroppedPaths } from "./runtime/openPathEvents";
import { subscribeToPendingOpenPaths } from "./runtime/pendingOpenPaths";
import type { UnlistenFn } from "@tauri-apps/api/event";

function App() {
  const environment = useMemo(() => createEnvironment(), []);
  // 确认一律走应用内模态（R-06 / R-11）：不依赖原生对话框的行为，
  // 端到端能直接点按钮，且文案与样式跟随应用设计系统
  const { ask: askConfirm, node: confirmNode } = useConfirmPrompt();
  const confirmDiscard = useCallback(
    (): Promise<boolean> =>
      askConfirm({
        title: "有未保存的改动",
        message: DISCARD_MESSAGE,
        confirmLabel: "丢弃并继续",
        cancelLabel: "留在当前文档",
        danger: true,
      }),
    [askConfirm],
  );
  const confirmDelete = useCallback(
    (message: string): Promise<boolean> =>
      askConfirm({
        title: "确认删除",
        message,
        confirmLabel: "移到回收站",
        danger: true,
      }),
    [askConfirm],
  );
  const workspace = useWorkspace(environment, { confirmDiscard, confirmDelete });
  const { settings, update: updateSettings } = useSettings();
  const [caret, setCaret] = useState<CaretPosition>({ line: 1, column: 1 });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [activeHeading, setActiveHeading] = useState("");
  const [workspaceRestoreReady, setWorkspaceRestoreReady] = useState(environment.kind === "browser");
  /** 文件树的编辑状态（R-06）：新建/重命名的输入框由 App 统一持有 */
  const [treeEdit, setTreeEdit] = useState<TreeEdit | null>(null);
  /** 面板拖拽（R-39）需要容器的实时矩形 */
  const appBodyRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const openExternalPathRef = useRef(workspace.openExternalPath);
  const openWorkspaceRef = useRef(workspace.openWorkspace);
  const noticeRef = useRef(workspace.notice);
  const settingsRef = useRef(settings);
  const startupQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    openExternalPathRef.current = workspace.openExternalPath;
    openWorkspaceRef.current = workspace.openWorkspace;
    noticeRef.current = workspace.notice;
    settingsRef.current = settings;
  }, [settings, workspace.openExternalPath, workspace.openWorkspace, workspace.notice]);

  // R-33：Tauri 报告原生拖放路径；浏览器形态没有本机文件路径可供打开。
  useEffect(() => {
    if (environment.kind !== "tauri") return;

    let active = true;
    let unlisten: UnlistenFn | null = null;
    void subscribeToDroppedPaths(
      (path) => {
        if (active) void openExternalPathRef.current(path);
      },
      () => noticeRef.current("一次只能拖入一个文件或文件夹"),
    )
      .then((stop) => {
        if (active) unlisten = stop;
        else stop();
      })
      .catch(() => {
        if (active) noticeRef.current("无法启用文件拖放");
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [environment.kind]);

  // 视图模式（R-13）：受控于 App——大纲点击需要跨组件切换视图（R-22）
  const [mode, setMode] = useState<ViewMode>("split");

  // 换文件时复位视图模式：非 Markdown 直接给源码视图
  const filePath = workspace.file?.path ?? null;
  const fileIsMarkdown = filePath !== null && isMarkdownPath(filePath);
  useEffect(() => {
    if (filePath === null) return;
    setMode(isMarkdownPath(filePath) ? "split" : "source");
  }, [filePath]);

  // 大纲（R-22）：标题来自预览渲染后的真实 DOM
  const [headings, setHeadings] = useState<HeadingInfo[]>([]);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);

  const handleHeadings = useCallback((next: HeadingInfo[]) => setHeadings(next), []);
  useEffect(() => {
    const container = previewRef.current;
    if (!container) return;
    const update = () => {
      const top = container.getBoundingClientRect().top + 40;
      const nodes = Array.from(container.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"));
      let current = nodes[0]?.id ?? "";
      for (const node of nodes) { if (node.getBoundingClientRect().top <= top) current = node.id; else break; }
      if (container.scrollTop > 0 && container.scrollTop + container.clientHeight >= container.scrollHeight - 2) current = nodes[nodes.length - 1]?.id ?? current;
      setActiveHeading(current);
    };
    container.addEventListener("scroll", update, { passive: true });
    update();
    return () => container.removeEventListener("scroll", update);
  }, [headings, mode]);

  /**
   * 图片解析（R-18）：以**当前文件所在目录**为基准，把文档里的相对路径解析成工作区路径，
   * 再交给存储实现换成可加载的 URL。越界（`../../`）或解析不出时返回 null——
   * 渲染层会保留原 src，浏览器加载失败后界面显示占位。
   */
  const imageSrc = useCallback(
    (src: string): string | null => {
      const root = workspace.file?.workspaceRoot;
      const provider = root ? workspace.providerFor(root) : null;
      if (filePath === null || provider === null) return null;
      try {
        return provider.resolveAssetUrl(joinRelPath(dirnameOf(filePath), src));
      } catch {
        return null;
      }
    },
    [filePath, workspace.file?.workspaceRoot, workspace.providerFor],
  );

  const scrollToHeading = useCallback((anchor: string): void => {
    const container = previewRef.current;
    if (container === null) return;
    const target = resolveAnchor(container, `#${anchor}`);
    target?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  const handleOutlineSelect = useCallback(
    (anchor: string): void => {
      if (mode === "source") {
        // 源码视图下没有预览可滚：先切到分屏，等预览挂载后再滚过去
        setMode("split");
        setPendingAnchor(anchor);
        return;
      }
      scrollToHeading(anchor);
    },
    [mode, scrollToHeading],
  );

  useEffect(() => {
    if (pendingAnchor === null) return;
    const container = previewRef.current;
    if (container === null) return;
    const target = resolveAnchor(container, `#${pendingAnchor}`);
    target?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (target) setPendingAnchor(null);
  }, [pendingAnchor, mode, headings]);

  // R-11：脏着关窗口要拦一下。浏览器预览形态走 beforeunload（尽力而为），
  // Tauri 形态用原生对话框，确认后才真正关窗。
  // 关闭窗口时的保护也走同一个应用内确认框（原生确认框在本环境会静默放行）
  // 关闭窗口时的保护也走同一个应用内确认框（原生确认框在本环境会静默放行）
  useCloseGuard(workspace.isDirty, environment.kind, confirmDiscard);

  // R-02 / R-34：先接收命令行与第二实例路径，再决定是否恢复上次工作区。
  const resumedRef = useRef(false);
  useEffect(() => {
    if (environment.kind !== "tauri" || resumedRef.current) return;
    resumedRef.current = true;
    let active = true;
    let unlistenPaths: UnlistenFn | null = null;
    const enqueuePath = (path: string): Promise<void> => {
      startupQueueRef.current = startupQueueRef.current
        .then(() => {
          if (active) return openExternalPathRef.current(path);
        })
        .catch((error: unknown) => {
          if (active) noticeRef.current(String(error));
        });
      return startupQueueRef.current;
    };

    void subscribeToPendingOpenPaths(
      enqueuePath,
      (error) => {
        if (active) noticeRef.current(`接收启动路径失败：${String(error)}`);
      },
    )
      .then(({ unlisten, initialPathCount }) => {
        if (!active) {
          unlisten();
          return;
        }
        unlistenPaths = unlisten;
        // 命令行已指定文件或目录时，以该路径为准。
        if (initialPathCount === 0 && settingsRef.current.workspaceRoots.length > 0) {
          startupQueueRef.current = startupQueueRef.current.then(() => {
            if (active) return openWorkspaceRef.current(settingsRef.current.workspaceRoots);
          }).finally(() => {
            if (active) setWorkspaceRestoreReady(true);
          });
        } else {
          void startupQueueRef.current.finally(() => {
            if (active) setWorkspaceRestoreReady(true);
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        noticeRef.current(`启动路径初始化失败：${String(error)}`);
        const workspaceRoots = settingsRef.current.workspaceRoots;
        if (workspaceRoots.length > 0) {
          startupQueueRef.current = startupQueueRef.current.then(() => {
            if (active) return openWorkspaceRef.current(workspaceRoots);
          }).finally(() => {
            if (active) setWorkspaceRestoreReady(true);
          });
        } else {
          setWorkspaceRestoreReady(true);
        }
      });

    return () => {
      active = false;
      unlistenPaths?.();
    };
    // 只在首帧恢复一次；依赖刻意留空
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 保存全部已加载根目录（R-02）。恢复完成前不写空列表覆盖旧设置。
  const workspaceRoots = workspace.workspaces.map((item) => item.root);
  useEffect(() => {
    if (workspaceRestoreReady) updateSettings({ workspaceRoots });
  }, [workspaceRestoreReady, workspaceRoots.join("\u0000"), updateSettings]);

  // Ctrl+S / Cmd+S 保存。只注册一次监听，用 ref 取到最新的 save，避免每次渲染都重绑。
  const saveRef = useRef(workspace.save);
  useEffect(() => {
    saveRef.current = workspace.save;
  }, [workspace.save]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "F8") { event.preventDefault(); setFocusMode(value => !value); return; }
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "p") { event.preventDefault(); setQuickOpen(true); }
      if (event.key === "\\") { event.preventDefault(); setMode(value => value === "split" ? "preview" : value === "preview" ? "source" : "split"); }
      if (event.altKey && ["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        void indexFiles(workspace.workspaces, workspace.providerFor).then(files => {
          const candidates = files.filter(item => !workspace.onlyMarkdown || isMarkdownPath(item.path));
          const current = candidates.findIndex(item => item.path === workspace.file?.path && item.root === workspace.file?.workspaceRoot);
          const next = candidates[(current + (event.key === "ArrowDown" ? 1 : -1) + candidates.length) % candidates.length];
          if (next) return workspace.openFile(next.path, next.root);
        }).catch(error => workspace.notice(String(error)));
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [workspace]);

  return (
    <main className="app">
      <header className="app-header">
        <span className="app-mark" aria-hidden="true" />
        {/* 刻意不用 h1：标题大纲应当由文档内容独占，
            否则外壳标题会和文档的一级标题挤在同一层，屏幕阅读器与查询都会变混乱 */}
        <span className="app-title">mdreader</span>

        {workspace.environmentKind === "browser" ? (
          <span className="chip chip-warn" data-testid="browser-badge">
            浏览器预览模式 · 数据仅存于内存
          </span>
        ) : null}

        <span className="app-spacer" />
        <button className="btn btn-ghost" onClick={() => setQuickOpen(true)} title="Ctrl+P">快速打开</button>
        <button className="btn btn-ghost" aria-pressed={settings.showTree} onClick={() => updateSettings({ showTree: !settings.showTree })}>文件树</button>
        <button className="btn btn-ghost" aria-pressed={settings.showOutline} onClick={() => updateSettings({ showOutline: !settings.showOutline })}>大纲</button>
        <button className="btn btn-ghost" aria-pressed={focusMode} onClick={() => setFocusMode(value => !value)} title="F8">{focusMode ? "退出专注" : "专注"}</button>

        <div className="settings-anchor">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setSettingsOpen((open) => !open)}
            aria-expanded={settingsOpen}
            aria-haspopup="dialog"
            data-testid="open-settings"
          >
            设置
          </button>
          {settingsOpen ? (
            <SettingsPopover
              settings={settings}
              onChange={updateSettings}
              onClose={() => setSettingsOpen(false)}
            />
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void workspace.openWorkspace()}
          disabled={workspace.busy}
          data-testid="open-workspace"
        >
          {workspace.workspaces.length === 0 ? "打开工作区" : "添加文件夹"}
        </button>

        {workspace.workspaces.length > 0 ? (
          <>
            <label className="switch">
              <input
                type="checkbox"
                checked={workspace.onlyMarkdown}
                onChange={(event) => workspace.setOnlyMarkdown(event.target.checked)}
                data-testid="only-markdown"
              />
              只看 .md
            </label>
          </>
        ) : null}
      </header>

      {workspace.error ? (
        <div className="banner banner-error" role="alert" data-testid="error-banner">
          <span>{workspace.error}</span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={workspace.dismissError}
            data-testid="dismiss-error"
          >
            知道了
          </button>
        </div>
      ) : null}

      <div
        className={`app-body${workspace.workspaces.length > 0 ? " app-body--workspace" : ""}${focusMode || (!settings.showTree && !settings.showOutline) ? " app-body--focused" : ""}`}
        ref={appBodyRef}
      >
        <aside className="sidebar" aria-label="工作区" ref={sidebarRef}>
          {workspace.workspaces.length > 0 ? (
            <>
              <nav className="tree-pane" aria-label="文件树" hidden={!settings.showTree}>
                <label>排序 <select aria-label="文件排序" value={settings.treeSort} onChange={e => updateSettings({ treeSort: e.target.value as "name" | "modified" })}>
                  <option value="name">名称</option><option value="modified">修改时间</option>
                </select></label>
                {workspace.workspaces.map((info) => {
                  const collapsed = workspace.isWorkspaceCollapsed(info.root);
                  const fileInGroup = workspace.file?.workspaceRoot === info.root;
                  const groupDirectory = fileInGroup && workspace.file
                    ? dirnameOf(workspace.file.path)
                    : "";
                  const groupEdit = treeEdit?.workspaceRoot === info.root ? treeEdit : null;
                  return (
                    <section className="workspace-group" key={info.root}>
                      <div className="workspace-group-head" title={info.root}>
                        <button
                          type="button"
                          className="workspace-group-toggle"
                          aria-expanded={!collapsed}
                          aria-label={`${collapsed ? "展开" : "收起"} ${info.name}`}
                          onClick={() => workspace.toggleWorkspace(info.root)}
                          data-testid={`workspace-toggle-${info.name}`}
                        >
                          <span aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
                          <span className="workspace-group-name" data-testid="workspace-name">{info.name}</span>
                        </button>
                        <div className="workspace-group-actions">
                          <button
                            type="button"
                            className="tree-action"
                            title={`新建文件（位置：${groupDirectory || "工作区根目录"}）`}
                            aria-label={`在 ${info.name} 中新建文件`}
                            data-testid={workspace.workspaces.length === 1 ? "new-file" : `new-file-${info.name}`}
                            onClick={() => {
                              workspace.expandDirectory(groupDirectory, info.root);
                              setTreeEdit({ kind: "create", parent: groupDirectory, entryKind: "file", workspaceRoot: info.root });
                            }}
                          >＋</button>
                          <button
                            type="button"
                            className="tree-action"
                            title={`新建文件夹（位置：${groupDirectory || "工作区根目录"}）`}
                            aria-label={`在 ${info.name} 中新建文件夹`}
                            data-testid={workspace.workspaces.length === 1 ? "new-directory" : `new-directory-${info.name}`}
                            onClick={() => {
                              workspace.expandDirectory(groupDirectory, info.root);
                              setTreeEdit({ kind: "create", parent: groupDirectory, entryKind: "directory", workspaceRoot: info.root });
                            }}
                          >＋▰</button>
                          <button
                            type="button"
                            className="tree-action tree-action-danger workspace-remove"
                            title={`从程序中移除 ${info.name}`}
                            aria-label={`从程序中移除 ${info.name}`}
                            data-testid={`remove-workspace-${info.name}`}
                            onClick={() => void workspace.closeWorkspace(info.root)}
                          >移除</button>
                        </div>
                      </div>
                      {!collapsed ? (
                        <FileTree
                          entriesFor={(path) => [...workspace.entriesFor(path, info.root)].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "directory" ? -1 : 1) || (settings.treeSort === "modified" ? (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0) : 0) || a.name.localeCompare(b.name))}
                          isExpanded={(path) => workspace.isExpanded(path, info.root)}
                          currentPath={fileInGroup ? workspace.file?.path ?? null : null}
                          onToggle={(path) => void workspace.toggleDirectory(path, info.root)}
                          onOpen={(path) => void workspace.openFile(path, info.root)}
                          edit={groupEdit}
                          onEditChange={(next) => setTreeEdit(next ? { ...next, workspaceRoot: info.root } : null)}
                          onCreate={(parent, name, kind) => {
                            setTreeEdit(null);
                            void workspace.createEntry(parent, name, kind, info.root);
                          }}
                          onRename={(path, newName) => {
                            setTreeEdit(null);
                            void askConfirm({ title: "确认重命名", message: `将 ${path} 重命名为 ${newName}？`, confirmLabel: "重命名" }).then(confirmed => { if (confirmed) return workspace.renameEntry(path, newName, info.root); });
                          }}
                          onRemove={(path) => void workspace.removeEntry(path, info.root)}
                        />
                      ) : null}
                    </section>
                  );
                })}
              </nav>
              {settings.showOutline && fileIsMarkdown && headings.length > 0 ? (
                <>
                  {/* 大纲高度（R-39）：上下拖动，只改 --outline-h */}
                  <ResizeHandle
                    orientation="horizontal"
                    containerRef={sidebarRef}
                    cssVariable="--outline-h"
                    value={settings.outlineHeight}
                    min={120}
                    max={420}
                    otherMin={160}
                    resetValue={200}
                    label="调整大纲面板高度"
                    testId="outline-resize"
                    onCommit={(next) => updateSettings({ outlineHeight: next })}
                  />
                  <section className="outline-pane" aria-label="大纲">
                    <div className="sidebar-head">大纲</div>
                    <Outline activeId={activeHeading} headings={headings} onSelect={handleOutlineSelect} />
                  </section>
                </>
              ) : null}
            </>
          ) : (
            <div className="sidebar-empty">
              <span className="empty-glyph" aria-hidden="true" />
              <p className="empty-title">还没有打开工作区</p>
              <p className="empty-hint">点右上角「打开工作区」，选择一个文件夹。</p>
            </div>
          )}
        </aside>

        {/* 侧栏宽度（R-39）：手柄是独立的一列，拖动时只改 --sidebar-w */}
        {workspace.workspaces.length > 0 ? (
          <ResizeHandle
            orientation="vertical"
            containerRef={appBodyRef}
            cssVariable="--sidebar-w"
            value={settings.sidebarWidth}
            min={180}
            max={480}
            otherMin={360}
            resetValue={272}
            label="调整工作区面板宽度"
            testId="sidebar-resize"
            onCommit={(next) => updateSettings({ sidebarWidth: next })}
          />
        ) : null}

        <EditorPane
          file={workspace.file}
          isDirty={workspace.isDirty}
          externallyChanged={workspace.externallyChanged}
          busy={workspace.busy}
          mode={mode}
          onModeChange={setMode}
          onChange={workspace.setText}
          onEncodingChange={workspace.setEncoding}
          onSave={() => void workspace.save()}
          onReload={() => void workspace.reloadFromDisk()}
          onOverwrite={() => void workspace.overwrite()}
          onCaretChange={setCaret}
          onNotice={workspace.notice}
          onOpenRelative={(href) => { void workspace.openRelativeLink(href).then(path => { if (path && href.includes("#")) { setMode("split"); setPendingAnchor(href.slice(href.indexOf("#") + 1)); } }); }}
          imageSrc={imageSrc}
          previewRef={previewRef}
          onHeadings={handleHeadings}
          splitRatio={settings.splitRatio}
          tabSize={settings.tabSize}
          verticalSplit={settings.verticalSplit}
          onVerticalSplitChange={() => updateSettings({ verticalSplit: !settings.verticalSplit })}
          readDisk={() => workspace.providerFor(workspace.file!.workspaceRoot)!.readFile(workspace.file!.path).then(content => content.text)}
          onSplitRatioChange={(ratio) => updateSettings({ splitRatio: ratio })}
        />
      </div>

      <StatusBar
        workspaceName={workspace.workspace?.name ?? null}
        filePath={workspace.file?.path ?? null}
        isDirty={workspace.isDirty}
        externallyChanged={workspace.externallyChanged}
        text={workspace.file?.text ?? ""}
        caret={caret}
        status={workspace.status}
      />

      {/* 应用内确认框（R-06 / R-11）：挂在 body 上，不参与主布局 */}
      {confirmNode}
      {quickOpen ? <QuickOpen roots={workspace.workspaces} providerFor={workspace.providerFor} onlyMarkdown={workspace.onlyMarkdown}
        onClose={() => setQuickOpen(false)} onOpen={item => { setQuickOpen(false); void workspace.openFile(item.path, item.root); }} /> : null}
    </main>
  );
}

export default App;

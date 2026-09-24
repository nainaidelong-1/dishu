/**
 * 应用外壳：装配运行环境、工作区状态与三个界面区块。
 *
 * 这一层刻意保持"薄"——业务逻辑都在 `useWorkspace`，因此界面测试可以只替换环境
 * （注入内存 provider）就能驱动完整主链路，不需要原生层。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import "./App.css";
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

  /** 新建操作的目标目录：当前文件所在目录，没有打开文件时是工作区根 */
  const activeDirectory = filePath === null ? "" : dirnameOf(filePath);

  // 大纲（R-22）：标题来自预览渲染后的真实 DOM
  const [headings, setHeadings] = useState<HeadingInfo[]>([]);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);

  const handleHeadings = useCallback((next: HeadingInfo[]) => setHeadings(next), []);

  /**
   * 图片解析（R-18）：以**当前文件所在目录**为基准，把文档里的相对路径解析成工作区路径，
   * 再交给存储实现换成可加载的 URL。越界（`../../`）或解析不出时返回 null——
   * 渲染层会保留原 src，浏览器加载失败后界面显示占位。
   */
  const imageSrc = useCallback(
    (src: string): string | null => {
      if (filePath === null) return null;
      try {
        return workspace.provider.resolveAssetUrl(joinRelPath(dirnameOf(filePath), src));
      } catch {
        return null;
      }
    },
    [filePath, workspace.provider],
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
    setPendingAnchor(null);
  }, [pendingAnchor, mode]);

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
        if (initialPathCount === 0 && settingsRef.current.lastWorkspaceRoot) {
          startupQueueRef.current = startupQueueRef.current.then(() => {
            if (active) return openWorkspaceRef.current(settingsRef.current.lastWorkspaceRoot!);
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        noticeRef.current(`启动路径初始化失败：${String(error)}`);
        const lastWorkspaceRoot = settingsRef.current.lastWorkspaceRoot;
        if (lastWorkspaceRoot) {
          startupQueueRef.current = startupQueueRef.current.then(() => {
            if (active) return openWorkspaceRef.current(lastWorkspaceRoot);
          });
        }
      });

    return () => {
      active = false;
      unlistenPaths?.();
    };
    // 只在首帧恢复一次；依赖刻意留空
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 记住当前工作区（R-02）：下次启动直接回到这里
  const workspaceRoot = workspace.workspace?.root ?? null;
  useEffect(() => {
    if (workspaceRoot !== null) updateSettings({ lastWorkspaceRoot: workspaceRoot });
  }, [workspaceRoot, updateSettings]);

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
          打开工作区
        </button>

        {workspace.workspace ? (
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
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void workspace.closeWorkspace()}
              data-testid="close-workspace"
            >
              关闭
            </button>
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
        className={`app-body${workspace.workspace ? " app-body--workspace" : ""}`}
        ref={appBodyRef}
      >
        <aside className="sidebar" aria-label="工作区" ref={sidebarRef}>
          {workspace.workspace ? (
            <>
              <div className="sidebar-head" title={workspace.workspace.root} data-testid="workspace-name">
                {workspace.workspace.name}
              </div>
              {/* 新建位置：优先"当前文件所在目录"（多数时候用户就是想在旁边加一篇），否则根目录 */}
              <div className="sidebar-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  title={`新建文件（位置：${activeDirectory === "" ? "工作区根目录" : activeDirectory}）`}
                  data-testid="new-file"
                  onClick={() => {
                    workspace.expandDirectory(activeDirectory);
                    setTreeEdit({ kind: "create", parent: activeDirectory, entryKind: "file" });
                  }}
                >
                  ＋ 文件
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  title={`新建文件夹（位置：${activeDirectory === "" ? "工作区根目录" : activeDirectory}）`}
                  data-testid="new-directory"
                  onClick={() => {
                    workspace.expandDirectory(activeDirectory);
                    setTreeEdit({ kind: "create", parent: activeDirectory, entryKind: "directory" });
                  }}
                >
                  ＋ 文件夹
                </button>
              </div>
              <nav className="tree-pane" aria-label="文件树">
                <FileTree
                  entriesFor={workspace.entriesFor}
                  isExpanded={workspace.isExpanded}
                  currentPath={workspace.file?.path ?? null}
                  onToggle={(path) => void workspace.toggleDirectory(path)}
                  onOpen={(path) => void workspace.openFile(path)}
                  edit={treeEdit}
                  onEditChange={setTreeEdit}
                  onCreate={(parent, name, kind) => {
                    setTreeEdit(null);
                    void workspace.createEntry(parent, name, kind);
                  }}
                  onRename={(path, newName) => {
                    setTreeEdit(null);
                    void workspace.renameEntry(path, newName);
                  }}
                  onRemove={(path) => void workspace.removeEntry(path)}
                />
              </nav>
              {fileIsMarkdown && headings.length > 0 ? (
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
                    <Outline headings={headings} onSelect={handleOutlineSelect} />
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
        {workspace.workspace ? (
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
          onOpenRelative={(href) => void workspace.openRelativeLink(href)}
          imageSrc={imageSrc}
          previewRef={previewRef}
          onHeadings={handleHeadings}
          splitRatio={settings.splitRatio}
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
    </main>
  );
}

export default App;

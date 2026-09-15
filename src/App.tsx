/**
 * 应用外壳：装配运行环境、工作区状态与三个界面区块。
 *
 * 这一层刻意保持"薄"——业务逻辑都在 `useWorkspace`，因此界面测试可以只替换环境
 * （注入内存 provider）就能驱动完整主链路，不需要原生层。
 */

import { useEffect, useMemo, useRef, useState } from "react";

import "./App.css";
import { EditorPane } from "./components/EditorPane";
import { FileTree } from "./components/FileTree";
import { SettingsPopover } from "./components/SettingsPopover";
import { StatusBar } from "./components/StatusBar";
import { createEnvironment } from "./storage/environment";
import type { CaretPosition } from "./workspace/caret";
import { createConfirmDiscard } from "./workspace/confirmDiscard";
import { useCloseGuard } from "./workspace/useCloseGuard";
import { useWorkspace } from "./workspace/useWorkspace";
import { useSettings } from "./settings/useSettings";

function App() {
  const environment = useMemo(() => createEnvironment(), []);
  const confirmDiscard = useMemo(() => createConfirmDiscard(environment.kind), [environment.kind]);
  const workspace = useWorkspace(environment, { confirmDiscard });
  const { settings, update: updateSettings } = useSettings();
  const [caret, setCaret] = useState<CaretPosition>({ line: 1, column: 1 });
  const [settingsOpen, setSettingsOpen] = useState(false);

  // R-11：脏着关窗口要拦一下。浏览器预览形态走 beforeunload（尽力而为），
  // Tauri 形态用原生对话框，确认后才真正关窗。
  useCloseGuard(workspace.isDirty, environment.kind, confirmDiscard);

  // R-02：启动时恢复上次的工作区。只在 Tauri 形态做——
  // 浏览器形态的工作区是内存示例，恢复它没有意义。
  const resumedRef = useRef(false);
  useEffect(() => {
    if (environment.kind !== "tauri" || resumedRef.current) return;
    resumedRef.current = true;
    if (settings.lastWorkspaceRoot) void workspace.openWorkspace(settings.lastWorkspaceRoot);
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

      <div className="app-body">
        <aside className="sidebar" aria-label="工作区">
          {workspace.workspace ? (
            <>
              <div className="sidebar-head" title={workspace.workspace.root} data-testid="workspace-name">
                {workspace.workspace.name}
              </div>
              <FileTree
                entriesFor={workspace.entriesFor}
                isExpanded={workspace.isExpanded}
                currentPath={workspace.file?.path ?? null}
                onToggle={(path) => void workspace.toggleDirectory(path)}
                onOpen={(path) => void workspace.openFile(path)}
              />
            </>
          ) : (
            <div className="sidebar-empty">
              <span className="empty-glyph" aria-hidden="true" />
              <p className="empty-title">还没有打开工作区</p>
              <p className="empty-hint">点右上角「打开工作区」，选择一个文件夹。</p>
            </div>
          )}
        </aside>

        <EditorPane
          file={workspace.file}
          isDirty={workspace.isDirty}
          externallyChanged={workspace.externallyChanged}
          busy={workspace.busy}
          onChange={workspace.setText}
          onSave={() => void workspace.save()}
          onReload={() => void workspace.reloadFromDisk()}
          onOverwrite={() => void workspace.overwrite()}
          onCaretChange={setCaret}
          onNotice={workspace.notice}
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
    </main>
  );
}

export default App;

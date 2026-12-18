import React, { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Code2,
  Columns2,
  Cookie,
  PanelLeft,
  Rows2,
  Terminal,
} from "lucide-react";
import { isTauriRuntime } from "./api/tauri";
import { EnvironmentEditor } from "./components/EnvironmentEditor";
import { MockServerTab } from "./components/MockServerTab";
import {
  CodeDrawer,
  ConsoleDrawer,
  CookieManagerModal,
  ImportModal,
  SettingsModal,
} from "./components/ModalsAndDrawers";
import { RealtimeTab } from "./components/RealtimeTab";
import { RequestPane } from "./components/RequestPane";
import { ResponsePane } from "./components/ResponsePane";
import { RunnerTab } from "./components/RunnerTab";
import { Sidebar } from "./components/Sidebar";
import { TabBar } from "./components/TabBar";
import { TopBar } from "./components/TopBar";
import { useAppStore } from "./store/useAppStore";
import type { MockRequestLog } from "./types";

export const App: React.FC = () => {
  const {
    workspace,
    init,
    tabs,
    activeTabId,
    openNewRequestTab,
    saveActiveRequest,
    sendActiveRequest,
    toggleSidebar,
    consoleOpen,
    setConsoleOpen,
    consoleLogs,
    codeDrawerOpen,
    setCodeDrawerOpen,
    setCookieModalOpen,
    setSettingsModalOpen,
    setImportModalOpen,
    updateSettings,
    appendMockLog,
    toastMessage,
  } = useAppStore();

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlistenMock: (() => void) | null = null;
    let unlistenMenu: (() => void) | null = null;
    listen<MockRequestLog>("mock-request-log", (ev) => {
      appendMockLog(ev.payload);
    }).then((fn) => {
      unlistenMock = fn;
    });
    listen<string>("menu-action", (ev) => {
      switch (ev.payload) {
        case "open-settings":
          setSettingsModalOpen(true);
          break;
        case "new-request":
          openNewRequestTab();
          break;
        case "save-request":
          saveActiveRequest();
          break;
        case "open-import":
          setImportModalOpen(true);
          break;
        case "toggle-console":
          setConsoleOpen(!useAppStore.getState().consoleOpen);
          break;
      }
    }).then((fn) => {
      unlistenMenu = fn;
    });
    return () => {
      if (unlistenMock) unlistenMock();
      if (unlistenMenu) unlistenMenu();
    };
  }, [appendMockLog, setSettingsModalOpen, openNewRequestTab, saveActiveRequest, setImportModalOpen, setConsoleOpen]);

  // Global Postman keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key === "Enter") {
        e.preventDefault();
        sendActiveRequest();
      } else if (e.key === ",") {
        e.preventDefault();
        setSettingsModalOpen(true);
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveActiveRequest();
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        openNewRequestTab();
      } else if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sendActiveRequest, saveActiveRequest, openNewRequestTab, setSettingsModalOpen]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  const layout = workspace.settings.layout || "vertical";

  return (
    <div className="app-shell">
      <TopBar searchInputRef={searchInputRef} />

      <div className="main-body">
        <Sidebar />

        <main className="workbench">
          <TabBar />

          {!activeTab ? (
            <div className="empty-state">
              <div style={{ fontSize: 15, color: "var(--text-primary)", fontWeight: 600 }}>
                Postbean
              </div>
              <span>Open a request from Collections or create a new tab.</span>
              <button className="btn btn-primary" onClick={openNewRequestTab}>
                New HTTP Request (⌘T)
              </button>
            </div>
          ) : activeTab.kind === "request" ? (
            <div className={`split-pane ${layout}`}>
              <RequestPane
                request={activeTab.request}
                loading={activeTab.loading}
                dirty={activeTab.dirty}
              />
              <ResponsePane
                response={activeTab.response}
                loading={activeTab.loading}
                error={activeTab.error}
              />
            </div>
          ) : activeTab.kind === "environment" ? (
            <EnvironmentEditor environmentId={activeTab.environmentId} />
          ) : activeTab.kind === "runner" ? (
            <RunnerTab collectionId={activeTab.collectionId} />
          ) : activeTab.kind === "realtime" ? (
            <RealtimeTab protocol={activeTab.protocol} sessionId={activeTab.sessionId} />
          ) : activeTab.kind === "mock" ? (
            <MockServerTab serverId={activeTab.serverId} />
          ) : (
            <EnvironmentEditor />
          )}

          <ConsoleDrawer />
        </main>

        <CodeDrawer />

        <aside className="right-rail">
          <button
            className="btn-icon"
            style={{ color: codeDrawerOpen ? "var(--brand)" : undefined }}
            title="Code Snippet (</>)"
            onClick={() => setCodeDrawerOpen(!codeDrawerOpen)}
          >
            <Code2 size={16} />
          </button>
          <button
            className="btn-icon"
            title="Manage Cookies"
            onClick={() => setCookieModalOpen(true)}
          >
            <Cookie size={16} />
          </button>
        </aside>
      </div>

      {/* Bottom Status Bar (Postman 26px) */}
      <footer className="status-bar">
        <div className="status-bar-group">
          <button className="status-bar-btn" onClick={toggleSidebar} title="Toggle Sidebar">
            <PanelLeft size={13} />
          </button>
          <button
            className="status-bar-btn"
            style={{ color: consoleOpen ? "var(--brand)" : undefined }}
            onClick={() => setConsoleOpen(!consoleOpen)}
          >
            <Terminal size={13} />
            <span>Console{consoleLogs.length > 0 ? ` (${consoleLogs.length})` : ""}</span>
          </button>
        </div>

        <div className="status-bar-group">
          <button className="status-bar-btn" onClick={() => setCookieModalOpen(true)}>
            <Cookie size={12} />
            <span>Cookies ({workspace.cookies.length})</span>
          </button>
          <button
            className="status-bar-btn"
            onClick={() =>
              updateSettings({ layout: layout === "vertical" ? "horizontal" : "vertical" })
            }
            title="Toggle Split Layout"
          >
            {layout === "vertical" ? <Rows2 size={13} /> : <Columns2 size={13} />}
            <span>{layout === "vertical" ? "Two-Pane Vertical" : "Two-Pane Horizontal"}</span>
          </button>
        </div>
      </footer>

      <ImportModal />
      <CookieManagerModal />
      <SettingsModal />

      {toastMessage && <div className="toast">{toastMessage}</div>}
    </div>
  );
};

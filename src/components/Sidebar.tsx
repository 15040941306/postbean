import React, { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Layers,
  Play,
  Plus,
  Server,
  Share,
  Trash2,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import type { CollectionItem } from "../types";

export const Sidebar: React.FC = () => {
  const {
    workspace,
    activeRail,
    sidebarCollapsed,
    setActiveRail,
    tabs,
    activeTabId,
    openRequestInTab,
    openEnvironmentTab,
    openGlobalsTab,
    openRunnerTab,
    openMockTab,
    runningMocks,
    createMockServer,
    deleteMockServer,
    createCollection,
    deleteCollection,
    addRequestToCollection,
    addFolderToCollection,
    deleteCollectionItem,
    duplicateCollectionRequest,
    exportCollectionJson,
    createEnvironment,
    deleteEnvironment,
    setActiveEnvironment,
    clearHistory,
    setImportModalOpen,
    showToast,
  } = useAppStore();

  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const activeReqId = activeTab?.kind === "request" ? activeTab.request.id : null;

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const handleExport = async (colId: string, colName: string) => {
    try {
      const json = await exportCollectionJson(colId);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${colName.replace(/\s+/g, "_")}.postman_collection.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported "${colName}" (Postman v2.1)`);
    } catch (e) {
      showToast(`Export failed: ${String(e)}`);
    }
  };

  const renderItems = (items: CollectionItem[], colId: string, depth: number) => {
    const q = filter.trim().toLowerCase();
    return items.map((item) => {
      if (item.itemType === "folder") {
        const isOpen = expanded[item.id] ?? true;
        return (
          <div key={item.id}>
            <div
              className="tree-row"
              style={{ paddingLeft: 8 + depth * 14 }}
              onClick={() => toggleExpand(item.id)}
            >
              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              {isOpen ? (
                <FolderOpen size={14} color="var(--text-secondary)" />
              ) : (
                <Folder size={14} color="var(--text-secondary)" />
              )}
              <span className="tree-row-label">{item.name}</span>
              <div className="tree-row-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  className="btn-icon"
                  title="Add Request"
                  onClick={() => addRequestToCollection(colId, item.id)}
                >
                  <FilePlus size={12} />
                </button>
                <button
                  className="btn-icon"
                  title="Delete Folder"
                  onClick={() => deleteCollectionItem(colId, item.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
            {isOpen && renderItems(item.items, colId, depth + 1)}
          </div>
        );
      }

      if (
        q &&
        !item.request.name.toLowerCase().includes(q) &&
        !item.request.url.toLowerCase().includes(q)
      ) {
        return null;
      }

      const isActive = activeReqId === item.request.id;
      return (
        <div
          key={item.id}
          className={`tree-row ${isActive ? "active" : ""}`}
          style={{ paddingLeft: 18 + depth * 14 }}
          onClick={() => openRequestInTab(item.request, colId)}
        >
          <span className={`method-badge method-${item.request.method}`}>
            {item.request.method === "DELETE" ? "DEL" : item.request.method}
          </span>
          <span className="tree-row-label">{item.request.name}</span>
          <div className="tree-row-actions" onClick={(e) => e.stopPropagation()}>
            <button
              className="btn-icon"
              title="Duplicate"
              onClick={() => duplicateCollectionRequest(colId, item.request)}
            >
              <Copy size={12} />
            </button>
            <button
              className="btn-icon"
              title="Delete"
              onClick={() => deleteCollectionItem(colId, item.id)}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      );
    });
  };

  return (
    <>
      <nav className="activity-rail">
        <button
          className={`rail-btn ${activeRail === "collections" ? "active" : ""}`}
          onClick={() => setActiveRail("collections")}
        >
          <Folder size={18} />
          <span>Collections</span>
        </button>
        <button
          className={`rail-btn ${activeRail === "environments" ? "active" : ""}`}
          onClick={() => setActiveRail("environments")}
        >
          <Layers size={18} />
          <span>Environments</span>
        </button>
        <button
          className={`rail-btn ${activeRail === "history" ? "active" : ""}`}
          onClick={() => setActiveRail("history")}
        >
          <Clock size={18} />
          <span>History</span>
        </button>
        <button
          className={`rail-btn ${activeRail === "mocks" ? "active" : ""}`}
          onClick={() => setActiveRail("mocks")}
        >
          <Server size={18} />
          <span>Mocks</span>
        </button>
      </nav>

      {!sidebarCollapsed && (
        <aside className="sidebar">
          {activeRail === "collections" && (
            <>
              <div className="sidebar-header">
                <span className="sidebar-title">Collections</span>
                <div className="sidebar-actions">
                  <button
                    className="btn-icon"
                    title="New Collection"
                    onClick={() => {
                      const name = window.prompt("Collection name:", "New Collection");
                      if (name !== null) createCollection(name);
                    }}
                  >
                    <Plus size={15} />
                  </button>
                  <button
                    className="btn"
                    style={{ height: 24, padding: "0 8px", fontSize: 11 }}
                    onClick={() => setImportModalOpen(true)}
                  >
                    Import
                  </button>
                </div>
              </div>
              <div className="sidebar-filter">
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter collections"
                />
              </div>
              <div className="sidebar-scroll">
                {workspace.collections.length === 0 ? (
                  <div className="empty-state">
                    <span>No collections yet</span>
                    <button
                      className="btn btn-primary"
                      onClick={() => createCollection("My Collection")}
                    >
                      Create Collection
                    </button>
                  </div>
                ) : (
                  workspace.collections.map((col) => {
                    const isOpen = expanded[col.id] ?? true;
                    return (
                      <div key={col.id} style={{ marginBottom: 4 }}>
                        <div
                          className="tree-row"
                          style={{ fontWeight: 600 }}
                          onClick={() => toggleExpand(col.id)}
                        >
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          <span className="tree-row-label">{col.name}</span>
                          <div className="tree-row-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              className="btn-icon"
                              title="Run Collection"
                              onClick={() => openRunnerTab(col.id)}
                            >
                              <Play size={12} color="var(--brand)" />
                            </button>
                            <button
                              className="btn-icon"
                              title="Add Request"
                              onClick={() => addRequestToCollection(col.id)}
                            >
                              <FilePlus size={12} />
                            </button>
                            <button
                              className="btn-icon"
                              title="Add Folder"
                              onClick={() => {
                                const fn = window.prompt("Folder name:", "New Folder");
                                if (fn !== null) addFolderToCollection(col.id, fn);
                              }}
                            >
                              <FolderPlus size={12} />
                            </button>
                            <button
                              className="btn-icon"
                              title="Export Postman v2.1 JSON"
                              onClick={() => handleExport(col.id, col.name)}
                            >
                              <Share size={12} />
                            </button>
                            <button
                              className="btn-icon"
                              title="Delete Collection"
                              onClick={() => deleteCollection(col.id)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        {isOpen && renderItems(col.items, col.id, 1)}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {activeRail === "environments" && (
            <>
              <div className="sidebar-header">
                <span className="sidebar-title">Environments</span>
                <button
                  className="btn-icon"
                  title="New Environment"
                  onClick={() => {
                    const name = window.prompt("Environment name:", "New Environment");
                    if (name !== null) createEnvironment(name);
                  }}
                >
                  <Plus size={15} />
                </button>
              </div>
              <div className="sidebar-scroll">
                <div
                  className={`tree-row ${activeTab?.kind === "globals" ? "active" : ""}`}
                  onClick={openGlobalsTab}
                >
                  <Globe size={14} color="var(--brand)" />
                  <span className="tree-row-label" style={{ fontWeight: 600 }}>
                    Globals
                  </span>
                  <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                    {workspace.globals.length}
                  </span>
                </div>
                <div
                  style={{
                    height: 1,
                    background: "var(--border-subtle)",
                    margin: "6px 8px",
                  }}
                />
                {workspace.environments.map((env) => {
                  const isActiveEnv = workspace.activeEnvironmentId === env.id;
                  const isTab =
                    activeTab?.kind === "environment" && activeTab.environmentId === env.id;
                  return (
                    <div
                      key={env.id}
                      className={`tree-row ${isTab ? "active" : ""}`}
                      onClick={() => openEnvironmentTab(env.id)}
                    >
                      <button
                        className="btn-icon"
                        style={{
                          width: 18,
                          height: 18,
                          color: isActiveEnv ? "var(--brand)" : "var(--text-muted)",
                        }}
                        title={isActiveEnv ? "Active Environment" : "Set Active"}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveEnvironment(isActiveEnv ? null : env.id);
                        }}
                      >
                        <Check size={13} />
                      </button>
                      <span className="tree-row-label">{env.name}</span>
                      <div className="tree-row-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          className="btn-icon"
                          title="Delete Environment"
                          onClick={() => deleteEnvironment(env.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {activeRail === "history" && (
            <>
              <div className="sidebar-header">
                <span className="sidebar-title">History</span>
                {workspace.history.length > 0 && (
                  <button
                    className="btn"
                    style={{ height: 22, padding: "0 8px", fontSize: 11 }}
                    onClick={clearHistory}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="sidebar-scroll">
                {workspace.history.length === 0 ? (
                  <div className="empty-state">
                    <span>No history yet</span>
                    <span style={{ fontSize: 11 }}>Requests you send will appear here</span>
                  </div>
                ) : (
                  workspace.history.map((entry) => (
                    <div
                      key={entry.id}
                      className="tree-row"
                      onClick={() => openRequestInTab(entry.request)}
                      title={`${entry.request.method} ${entry.request.url}`}
                    >
                      <span className={`method-badge method-${entry.request.method}`}>
                        {entry.request.method === "DELETE" ? "DEL" : entry.request.method}
                      </span>
                      <span className="tree-row-label" style={{ fontSize: 11.5 }}>
                        {entry.request.url || entry.request.name}
                      </span>
                      {entry.status && (
                        <span
                          className={
                            entry.status < 300
                              ? "status-ok"
                              : entry.status < 400
                                ? "status-warn"
                                : "status-err"
                          }
                          style={{ fontSize: 10 }}
                        >
                          {entry.status}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeRail === "mocks" && (
            <>
              <div className="sidebar-header">
                <span className="sidebar-title">Mock Servers</span>
                <button
                  className="btn-icon"
                  title="New Mock Server"
                  onClick={() => {
                    const name = window.prompt("Mock Server name:", "Local Mock Server");
                    if (name !== null) createMockServer(name, 3456);
                  }}
                >
                  <Plus size={15} />
                </button>
              </div>
              <div className="sidebar-scroll">
                {(workspace.mockServers || []).length === 0 ? (
                  <div className="empty-state">
                    <span>No local mock servers</span>
                    <button
                      className="btn btn-primary"
                      onClick={() => createMockServer("Local Mock Server", 3456)}
                    >
                      Create Mock Server
                    </button>
                  </div>
                ) : (
                  (workspace.mockServers || []).map((srv) => {
                    const isRunning = runningMocks[srv.id] !== undefined;
                    const isTab = activeTab?.kind === "mock" && activeTab.serverId === srv.id;
                    return (
                      <div
                        key={srv.id}
                        className={`tree-row ${isTab ? "active" : ""}`}
                        onClick={() => openMockTab(srv.id)}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            background: isRunning ? "var(--status-2xx)" : "var(--text-muted)",
                            flexShrink: 0,
                          }}
                          title={isRunning ? "Running" : "Stopped"}
                        />
                        <span className="tree-row-label">{srv.name}</span>
                        <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                          :{srv.port}
                        </span>
                        <div className="tree-row-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            className="btn-icon"
                            title="Delete Mock Server"
                            onClick={() => deleteMockServer(srv.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </aside>
      )}
    </>
  );
};

import React from "react";
import { Eye, Globe, Layers, Play, Plus, Radio, Server, X } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export const TabBar: React.FC = () => {
  const {
    workspace,
    tabs,
    activeTabId,
    setActiveTab,
    closeTab,
    openNewRequestTab,
    openRealtimeTab,
    setActiveEnvironment,
    quickLookOpen,
    setQuickLookOpen,
    openEnvironmentTab,
    openGlobalsTab,
  } = useAppStore();

  const activeEnv = workspace.environments.find(
    (e) => e.id === workspace.activeEnvironmentId
  );

  return (
    <div className="tab-bar">
      <div className="tabs-scroll">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          if (tab.kind === "request") {
            return (
              <div
                key={tab.id}
                className={`tab-item ${isActive ? "active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span className={`method-badge method-${tab.request.method}`}>
                  {tab.request.method === "DELETE" ? "DEL" : tab.request.method}
                </span>
                <span className="tab-title">{tab.request.name || "Untitled Request"}</span>
                {tab.dirty && <span className="dirty-dot" title="Unsaved changes" />}
                <button
                  className="tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  title="Close Tab"
                >
                  <X size={12} />
                </button>
              </div>
            );
          }

          if (tab.kind === "environment") {
            const env = workspace.environments.find((e) => e.id === tab.environmentId);
            return (
              <div
                key={tab.id}
                className={`tab-item ${isActive ? "active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Layers size={13} color="var(--brand)" />
                <span className="tab-title">{env?.name || "Environment"}</span>
                <button
                  className="tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            );
          }

          if (tab.kind === "runner") {
            const col = workspace.collections.find((c) => c.id === tab.collectionId);
            return (
              <div
                key={tab.id}
                className={`tab-item ${isActive ? "active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Play size={12} color="var(--brand)" />
                <span className="tab-title">Run: {col?.name || "Collection"}</span>
                <button
                  className="tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            );
          }

          if (tab.kind === "realtime") {
            return (
              <div
                key={tab.id}
                className={`tab-item ${isActive ? "active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Radio size={12} color={tab.protocol === "ws" ? "var(--method-put)" : "var(--method-patch)"} />
                <span className="tab-title">{tab.name}</span>
                <button
                  className="tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            );
          }

          if (tab.kind === "mock") {
            const srv = (workspace.mockServers || []).find((m) => m.id === tab.serverId);
            return (
              <div
                key={tab.id}
                className={`tab-item ${isActive ? "active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Server size={12} color="var(--status-2xx)" />
                <span className="tab-title">{srv?.name || "Mock Server"}</span>
                <button
                  className="tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            );
          }

          return (
            <div
              key={tab.id}
              className={`tab-item ${isActive ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Globe size={13} color="var(--brand)" />
              <span className="tab-title">Globals</span>
              <button
                className="tab-close"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}

        <button
          className="btn-icon"
          style={{ margin: "auto 2px" }}
          onClick={openNewRequestTab}
          title="New HTTP Request Tab (⌘T)"
        >
          <Plus size={15} />
        </button>
        <button
          className="btn"
          style={{ margin: "auto 2px", height: 22, padding: "0 6px", fontSize: 10 }}
          onClick={() => openRealtimeTab("ws")}
          title="New WebSocket Request"
        >
          +WS
        </button>
        <button
          className="btn"
          style={{ margin: "auto 2px", height: 22, padding: "0 6px", fontSize: 10 }}
          onClick={() => openRealtimeTab("sse")}
          title="New SSE Stream"
        >
          +SSE
        </button>
      </div>

      <div className="env-switcher-wrap">
        <select
          className="env-select"
          value={workspace.activeEnvironmentId ?? ""}
          onChange={(e) => setActiveEnvironment(e.target.value || null)}
          title="Active Environment"
        >
          <option value="">No Environment</option>
          {workspace.environments.map((env) => (
            <option key={env.id} value={env.id}>
              {env.name}
            </option>
          ))}
        </select>

        <button
          className="btn-icon"
          onClick={() => setQuickLookOpen(!quickLookOpen)}
          title="Environment Quick Look"
        >
          <Eye size={15} />
        </button>

        {quickLookOpen && (
          <div className="quicklook-popover">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
              }}
            >
              <strong>Environment: {activeEnv ? activeEnv.name : "None"}</strong>
              {activeEnv && (
                <button
                  style={{ color: "var(--brand)", fontSize: 11 }}
                  onClick={() => {
                    openEnvironmentTab(activeEnv.id);
                    setQuickLookOpen(false);
                  }}
                >
                  Edit
                </button>
              )}
            </div>
            {activeEnv && activeEnv.variables.length > 0 ? (
              <table className="kv-table" style={{ marginBottom: 12 }}>
                <thead>
                  <tr>
                    <th>Variable</th>
                    <th>Current</th>
                  </tr>
                </thead>
                <tbody>
                  {activeEnv.variables.map((v) => (
                    <tr key={v.id}>
                      <td style={{ padding: "4px 6px" }}>{v.key}</td>
                      <td style={{ padding: "4px 6px", color: "var(--text-secondary)" }}>
                        {v.varType === "secret" ? "••••••" : v.currentValue || v.initialValue}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ color: "var(--text-muted)", marginBottom: 12 }}>
                No active environment variables.
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
              }}
            >
              <strong>Globals</strong>
              <button
                style={{ color: "var(--brand)", fontSize: 11 }}
                onClick={() => {
                  openGlobalsTab();
                  setQuickLookOpen(false);
                }}
              >
                Edit
              </button>
            </div>
            {workspace.globals.length > 0 ? (
              <table className="kv-table">
                <thead>
                  <tr>
                    <th>Variable</th>
                    <th>Current</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace.globals.map((v) => (
                    <tr key={v.id}>
                      <td style={{ padding: "4px 6px" }}>{v.key}</td>
                      <td style={{ padding: "4px 6px", color: "var(--text-secondary)" }}>
                        {v.varType === "secret" ? "••••••" : v.currentValue || v.initialValue}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ color: "var(--text-muted)" }}>No global variables.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

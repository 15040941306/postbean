import React, { useState } from "react";
import { Copy, Play, Plus, Square, Trash2 } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { type MockRoute, uid } from "../types";

export const MockServerTab: React.FC<{ serverId: string }> = ({ serverId }) => {
  const {
    workspace,
    runningMocks,
    mockLogs,
    updateMockServer,
    startMock,
    stopMock,
    clearMockLogs,
    showToast,
  } = useAppStore();

  const server = (workspace.mockServers || []).find((m) => m.id === serverId);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(
    server?.routes[0]?.id ?? null
  );
  const [error, setError] = useState<string | null>(null);

  if (!server) {
    return <div className="empty-state">Mock server not found.</div>;
  }

  const runningPort = runningMocks[server.id];
  const isRunning = runningPort !== undefined;
  const serverLogs = mockLogs.filter((l) => l.serverId === server.id);
  const selectedRoute =
    server.routes.find((r) => r.id === selectedRouteId) ?? server.routes[0] ?? null;

  const handleToggleServer = async () => {
    setError(null);
    try {
      if (isRunning) {
        await stopMock(server.id);
      } else {
        await startMock(server.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const addRoute = async () => {
    const route: MockRoute = {
      id: uid(),
      method: "GET",
      path: "/api/new-route",
      status: 200,
      delayMs: 0,
      headers: [
        {
          id: uid(),
          key: "Content-Type",
          value: "application/json",
          description: "",
          enabled: true,
          fieldType: "text",
        },
      ],
      body: '{\n  "ok": true\n}',
      enabled: true,
    };
    await updateMockServer(server.id, (m) => ({ ...m, routes: [...m.routes, route] }));
    setSelectedRouteId(route.id);
  };

  const updateRoute = (routeId: string, patch: Partial<MockRoute>) => {
    updateMockServer(server.id, (m) => ({
      ...m,
      routes: m.routes.map((r) => (r.id === routeId ? { ...r, ...patch } : r)),
    }));
  };

  const deleteRoute = (routeId: string) => {
    updateMockServer(server.id, (m) => ({
      ...m,
      routes: m.routes.filter((r) => r.id !== routeId),
    }));
  };

  const baseUrl = `http://127.0.0.1:${runningPort ?? server.port}`;

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Header */}
      <div
        style={{
          padding: "10px 16px",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          background: "var(--bg-secondary)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <input
            className="req-name-input"
            value={server.name}
            onChange={(e) =>
              updateMockServer(server.id, (m) => ({ ...m, name: e.target.value }))
            }
          />
          <span
            style={{
              fontFamily: "monospace",
              fontSize: 11.5,
              padding: "3px 8px",
              borderRadius: 4,
              background: "var(--bg-tertiary)",
              border: "1px solid var(--border)",
            }}
          >
            {baseUrl}
          </span>
          <button
            className="btn-icon"
            title="Copy Base URL"
            onClick={async () => {
              await navigator.clipboard.writeText(baseUrl);
              showToast(`Copied ${baseUrl}`);
            }}
          >
            <Copy size={13} />
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "var(--text-secondary)" }}>Port</span>
            <input
              type="number"
              className="env-select"
              style={{ width: 80 }}
              disabled={isRunning}
              value={server.port}
              onChange={(e) =>
                updateMockServer(server.id, (m) => ({
                  ...m,
                  port: Number(e.target.value) || 3456,
                }))
              }
            />
          </label>
          <button
            className={`btn ${isRunning ? "" : "btn-primary"}`}
            style={{ height: 30, padding: "0 14px" }}
            onClick={handleToggleServer}
          >
            {isRunning ? <Square size={12} /> : <Play size={12} />}
            <span>{isRunning ? "Stop Mock Server" : "Start Mock Server"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: "8px 16px", color: "var(--status-4xx)" }}>{error}</div>
      )}

      {/* Split Routes + Editor */}
      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
        {/* Left Route List */}
        <div
          style={{
            width: 260,
            borderRight: "1px solid var(--border)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              padding: "8px 10px",
              borderBottom: "1px solid var(--border-subtle)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <strong>Routes ({server.routes.length})</strong>
            <button className="btn-icon" title="Add Route" onClick={addRoute}>
              <Plus size={14} />
            </button>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: 4 }}>
            {server.routes.map((r) => (
              <div
                key={r.id}
                className={`tree-row ${selectedRoute?.id === r.id ? "active" : ""}`}
                onClick={() => setSelectedRouteId(r.id)}
              >
                <span className={`method-badge method-${r.method}`}>{r.method}</span>
                <span className="tree-row-label" style={{ fontFamily: "monospace", fontSize: 11.5 }}>
                  {r.path}
                </span>
                <span style={{ fontSize: 10, color: "var(--text-muted)" }}>{r.status}</span>
                <button
                  className="btn-icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteRoute(r.id);
                  }}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Right Route Editor */}
        <div style={{ flex: 1, padding: 14, display: "flex", flexDirection: "column", gap: 10, overflow: "auto" }}>
          {!selectedRoute ? (
            <div className="empty-state">Select or add a mock route.</div>
          ) : (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <select
                  className="env-select"
                  value={selectedRoute.method}
                  onChange={(e) => updateRoute(selectedRoute.id, { method: e.target.value })}
                >
                  {["GET", "POST", "PUT", "PATCH", "DELETE", "ANY"].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  className="code-textarea"
                  style={{ flex: 1, minHeight: 30, height: 30, padding: "4px 10px" }}
                  value={selectedRoute.path}
                  onChange={(e) => updateRoute(selectedRoute.id, { path: e.target.value })}
                  placeholder="/api/users/:id"
                />
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ color: "var(--text-secondary)" }}>Status</span>
                  <input
                    type="number"
                    className="env-select"
                    style={{ width: 70 }}
                    value={selectedRoute.status}
                    onChange={(e) =>
                      updateRoute(selectedRoute.id, { status: Number(e.target.value) || 200 })
                    }
                  />
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ color: "var(--text-secondary)" }}>Delay ms</span>
                  <input
                    type="number"
                    className="env-select"
                    style={{ width: 70 }}
                    value={selectedRoute.delayMs}
                    onChange={(e) =>
                      updateRoute(selectedRoute.id, { delayMs: Number(e.target.value) || 0 })
                    }
                  />
                </label>
              </div>

              <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                Response Body (Restart mock server after editing routes to apply changes)
              </div>
              <textarea
                className="code-textarea"
                style={{ flex: 1, minHeight: 160 }}
                value={selectedRoute.body}
                onChange={(e) => updateRoute(selectedRoute.id, { body: e.target.value })}
                spellCheck={false}
              />
            </>
          )}
        </div>
      </div>

      {/* Live Request Log */}
      <div
        style={{
          height: 150,
          borderTop: "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          background: "var(--bg-secondary)",
        }}
      >
        <div
          style={{
            padding: "4px 12px",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <strong style={{ fontSize: 11 }}>Incoming Mock Requests ({serverLogs.length})</strong>
          <button
            className="btn"
            style={{ height: 20, fontSize: 10 }}
            onClick={() => clearMockLogs(server.id)}
          >
            Clear
          </button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", fontFamily: "monospace", fontSize: 11.5 }}>
          {serverLogs.length === 0 ? (
            <div style={{ padding: 12, color: "var(--text-muted)" }}>
              {isRunning
                ? `Listening on ${baseUrl} — send a request to see live logs.`
                : "Start the mock server to receive requests."}
            </div>
          ) : (
            serverLogs.map((l, i) => (
              <div
                key={`${l.timestamp}-${i}`}
                style={{
                  padding: "4px 12px",
                  borderBottom: "1px solid var(--border-subtle)",
                  display: "flex",
                  gap: 10,
                }}
              >
                <span style={{ color: "var(--text-muted)" }}>
                  {new Date(l.timestamp).toLocaleTimeString()}
                </span>
                <span className={`method-badge method-${l.method}`}>{l.method}</span>
                <span style={{ flex: 1 }}>{l.path}</span>
                <span className={l.matched ? "status-ok" : "status-err"}>{l.status}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from "react";
import { Copy, Plus, Trash2, Upload, X } from "lucide-react";
import { apiGenerateCode } from "../api/tauri";
import { useAppStore } from "../store/useAppStore";
import { uid } from "../types";

export const ImportModal: React.FC = () => {
  const { importModalOpen, setImportModalOpen, importFromText } = useAppStore();
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!importModalOpen) return null;

  const handleImport = async () => {
    setError(null);
    try {
      await importFromText(raw);
      setRaw("");
      setImportModalOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRaw(text);
  };

  return (
    <div className="modal-backdrop" onClick={() => setImportModalOpen(false)}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Import (Postman Collection v2.1, Environment JSON, or cURL)</span>
          <button className="btn-icon" onClick={() => setImportModalOpen(false)}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label className="btn" style={{ width: "fit-content" }}>
            <Upload size={13} />
            <span>Choose .json File</span>
            <input type="file" accept=".json,.txt" hidden onChange={handleFile} />
          </label>
          <textarea
            className="code-textarea"
            style={{ minHeight: 220 }}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="Paste cURL command, Postman Collection v2.1 JSON, or Postman Environment JSON..."
          />
          {error && <div style={{ color: "var(--status-4xx)" }}>{error}</div>}
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={() => setImportModalOpen(false)}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={handleImport} disabled={!raw.trim()}>
            Import
          </button>
        </div>
      </div>
    </div>
  );
};

export const CookieManagerModal: React.FC = () => {
  const { workspace, cookieModalOpen, setCookieModalOpen, addCookie, deleteCookie, clearCookies } =
    useAppStore();
  const [domain, setDomain] = useState("localhost");
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [path, setPath] = useState("/");

  if (!cookieModalOpen) return null;

  const handleAdd = async () => {
    if (!domain.trim() || !name.trim()) return;
    await addCookie({
      id: uid(),
      domain: domain.trim(),
      path: path.trim() || "/",
      name: name.trim(),
      value,
      expires: null,
      httpOnly: false,
      secure: false,
    });
    setName("");
    setValue("");
  };

  return (
    <div className="modal-backdrop" onClick={() => setCookieModalOpen(false)}>
      <div className="modal-card" style={{ width: 720 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Manage Cookies ({workspace.cookies.length})</span>
          <button className="btn-icon" onClick={() => setCookieModalOpen(false)}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              className="env-select"
              style={{ flex: 1, maxWidth: "none" }}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="Domain (e.g. api.example.com)"
            />
            <input
              className="env-select"
              style={{ flex: 1, maxWidth: "none" }}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Cookie Name"
            />
            <input
              className="env-select"
              style={{ flex: 1, maxWidth: "none" }}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Cookie Value"
            />
            <input
              className="env-select"
              style={{ width: 70 }}
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="/"
            />
            <button className="btn btn-primary" onClick={handleAdd}>
              <Plus size={13} /> Add
            </button>
          </div>

          {workspace.cookies.length === 0 ? (
            <div className="empty-state">No cookies stored yet.</div>
          ) : (
            <table className="kv-table">
              <thead>
                <tr>
                  <th>Domain</th>
                  <th>Name</th>
                  <th>Value</th>
                  <th>Path</th>
                  <th className="kv-del-cell" />
                </tr>
              </thead>
              <tbody>
                {workspace.cookies.map((c) => (
                  <tr key={c.id}>
                    <td style={{ padding: "4px 8px" }}>{c.domain}</td>
                    <td style={{ padding: "4px 8px", fontWeight: 500 }}>{c.name}</td>
                    <td style={{ padding: "4px 8px", fontFamily: "monospace" }}>{c.value}</td>
                    <td style={{ padding: "4px 8px" }}>{c.path}</td>
                    <td className="kv-del-cell">
                      <button className="btn-icon" onClick={() => deleteCookie(c.id)}>
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="modal-footer">
          {workspace.cookies.length > 0 && (
            <button className="btn" onClick={clearCookies}>
              Clear All
            </button>
          )}
          <button className="btn btn-primary" onClick={() => setCookieModalOpen(false)}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

const ACCENT_PRESETS = [
  { name: "Postman Orange", hex: "#ff6c37" },
  { name: "Ocean Blue", hex: "#2f80ed" },
  { name: "Emerald Green", hex: "#10b981" },
  { name: "Royal Purple", hex: "#8b5cf6" },
  { name: "Rose Red", hex: "#f43f5e" },
  { name: "Amber Gold", hex: "#f59e0b" },
  { name: "Teal Cyan", hex: "#06b6d4" },
  { name: "Indigo", hex: "#6366f1" },
];

export const SettingsModal: React.FC = () => {
  const { workspace, settingsModalOpen, setSettingsModalOpen, updateSettings } = useAppStore();

  if (!settingsModalOpen) return null;
  const s = workspace.settings;
  const currentAccent = (s.accentColor || "#ff6c37").toLowerCase();

  return (
    <div className="modal-backdrop" onClick={() => setSettingsModalOpen(false)}>
      <div className="modal-card" style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Settings</span>
          <button className="btn-icon" onClick={() => setSettingsModalOpen(false)}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Theme Mode</span>
            <select
              className="env-select"
              value={s.theme}
              onChange={(e) => updateSettings({ theme: e.target.value as "dark" | "light" })}
            >
              <option value="dark">Postman Dark</option>
              <option value="light">Postman Light</option>
            </select>
          </label>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Theme Accent Color</span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  type="color"
                  value={currentAccent}
                  onChange={(e) => updateSettings({ accentColor: e.target.value })}
                  title="Pick custom accent color"
                  style={{
                    width: 28,
                    height: 24,
                    padding: 0,
                    border: "1px solid var(--border)",
                    borderRadius: 4,
                    background: "transparent",
                    cursor: "pointer",
                  }}
                />
                <span style={{ fontFamily: "monospace", fontSize: 11.5, color: "var(--text-secondary)" }}>
                  {currentAccent.toUpperCase()}
                </span>
                {currentAccent !== "#ff6c37" && (
                  <button
                    className="btn"
                    style={{ height: 22, padding: "0 8px", fontSize: 10.5 }}
                    onClick={() => updateSettings({ accentColor: "#ff6c37" })}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {ACCENT_PRESETS.map((preset) => {
                const selected = currentAccent === preset.hex;
                return (
                  <button
                    key={preset.hex}
                    title={`${preset.name} (${preset.hex})`}
                    onClick={() => updateSettings({ accentColor: preset.hex })}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: preset.hex,
                      border: selected ? "2px solid var(--text-primary)" : "2px solid transparent",
                      boxShadow: selected ? "0 0 0 2px var(--bg-secondary) inset" : "none",
                      cursor: "pointer",
                    }}
                  />
                );
              })}
            </div>
          </div>

          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Workbench Layout</span>
            <select
              className="env-select"
              value={s.layout}
              onChange={(e) =>
                updateSettings({ layout: e.target.value as "vertical" | "horizontal" })
              }
            >
              <option value="vertical">Top / Bottom Split</option>
              <option value="horizontal">Left / Right Split</option>
            </select>
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span>Default Protocol</span>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                Used when a URL does not specify http:// or https://
              </span>
            </div>
            <select
              className="env-select"
              value={s.defaultProtocol || "https"}
              onChange={(e) =>
                updateSettings({ defaultProtocol: e.target.value as "http" | "https" })
              }
            >
              <option value="https">HTTPS (https://)</option>
              <option value="http">HTTP (http://)</option>
            </select>
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Global SSL Certificate Verification</span>
            <input
              type="checkbox"
              checked={s.sslVerification}
              onChange={(e) => updateSettings({ sslVerification: e.target.checked })}
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Default Request Timeout (ms)</span>
            <input
              type="number"
              className="env-select"
              style={{ width: 110 }}
              value={s.requestTimeoutMs}
              onChange={(e) =>
                updateSettings({ requestTimeoutMs: Number(e.target.value) || 30000 })
              }
            />
          </label>
        </div>
        <div className="modal-footer">
          <button className="btn btn-primary" onClick={() => setSettingsModalOpen(false)}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export const CodeDrawer: React.FC = () => {
  const {
    workspace,
    tabs,
    activeTabId,
    codeDrawerOpen,
    setCodeDrawerOpen,
    showToast,
  } = useAppStore();
  const [lang, setLang] = useState("curl");
  const [snippet, setSnippet] = useState("");

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const activeReq = activeTab?.kind === "request" ? activeTab.request : null;

  useEffect(() => {
    if (!codeDrawerOpen || !activeReq) return;
    const col = workspace.collections.find(
      (c) => activeTab?.kind === "request" && c.id === activeTab.collectionId
    );
    apiGenerateCode(
      activeReq,
      lang,
      workspace.activeEnvironmentId,
      col?.variables || [],
      workspace.settings.defaultProtocol || "https"
    )
      .then(setSnippet)
      .catch((e) => setSnippet(`// Error: ${String(e)}`));
  }, [
    codeDrawerOpen,
    activeReq,
    lang,
    workspace.activeEnvironmentId,
    workspace.collections,
    workspace.settings.defaultProtocol,
    activeTab,
  ]);

  if (!codeDrawerOpen) return null;

  return (
    <aside className="right-drawer">
      <div className="modal-header" style={{ padding: "8px 12px", fontSize: 13 }}>
        <span>Code Snippet</span>
        <button className="btn-icon" onClick={() => setCodeDrawerOpen(false)}>
          <X size={15} />
        </button>
      </div>
      <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 }}>
        {!activeReq ? (
          <div className="empty-state">Select a request tab to generate code snippets.</div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <select
                className="env-select"
                style={{ maxWidth: 230 }}
                value={lang}
                onChange={(e) => setLang(e.target.value)}
              >
                <optgroup label="Shell / Wire">
                  <option value="curl">cURL</option>
                  <option value="http">HTTP (Raw)</option>
                  <option value="shell-httpie">Shell - HTTPie</option>
                  <option value="shell-wget">Shell - Wget</option>
                  <option value="powershell-restmethod">PowerShell - RestMethod</option>
                </optgroup>
                <optgroup label="JavaScript">
                  <option value="javascript-fetch">JavaScript - Fetch</option>
                  <option value="javascript-axios">JavaScript - Axios</option>
                  <option value="javascript-xhr">JavaScript - XHR</option>
                  <option value="javascript-jquery">JavaScript - jQuery</option>
                </optgroup>
                <optgroup label="Node.js">
                  <option value="nodejs-fetch">NodeJs - Fetch</option>
                  <option value="nodejs-axios">NodeJs - Axios</option>
                  <option value="nodejs-native">NodeJs - Native</option>
                </optgroup>
                <optgroup label="Python">
                  <option value="python-requests">Python - Requests</option>
                  <option value="python-httpx">Python - HTTPX</option>
                  <option value="python-http-client">Python - http.client</option>
                </optgroup>
                <optgroup label="Rust">
                  <option value="rust-reqwest">Rust - reqwest</option>
                  <option value="rust-ureq">Rust - ureq</option>
                </optgroup>
                <optgroup label="Go">
                  <option value="go-native">Go - Native</option>
                </optgroup>
                <optgroup label="Java & Kotlin">
                  <option value="java-okhttp">Java - OkHttp</option>
                  <option value="java-httpclient">Java - HttpClient</option>
                  <option value="java-unirest">Java - Unirest</option>
                  <option value="kotlin-okhttp">Kotlin - OkHttp</option>
                </optgroup>
                <optgroup label="C#">
                  <option value="csharp-httpclient">C# - HttpClient</option>
                  <option value="csharp-restsharp">C# - RestSharp</option>
                </optgroup>
                <optgroup label="PHP & Ruby">
                  <option value="php-curl">PHP - cURL</option>
                  <option value="php-guzzle">PHP - Guzzle</option>
                  <option value="ruby-net-http">Ruby - Net::HTTP</option>
                </optgroup>
                <optgroup label="Mobile & Systems">
                  <option value="swift-urlsession">Swift - URLSession</option>
                  <option value="dart-http">Dart - http</option>
                  <option value="c-libcurl">C - libcurl</option>
                </optgroup>
              </select>
              <button
                className="btn"
                onClick={async () => {
                  await navigator.clipboard.writeText(snippet);
                  showToast("Code snippet copied");
                }}
              >
                <Copy size={12} /> Copy
              </button>
            </div>
            <pre className="code-viewer" style={{ flex: 1 }}>
              {snippet}
            </pre>
          </>
        )}
      </div>
    </aside>
  );
};

export const ConsoleDrawer: React.FC = () => {
  const { consoleOpen, setConsoleOpen, consoleLogs, clearConsoleLogs } = useAppStore();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (!consoleOpen) return null;

  return (
    <div className="console-drawer">
      <div className="console-header">
        <strong style={{ fontSize: 11.5 }}>Console ({consoleLogs.length})</strong>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn" style={{ height: 22, fontSize: 11 }} onClick={clearConsoleLogs}>
            Clear
          </button>
          <button className="btn-icon" onClick={() => setConsoleOpen(false)}>
            <X size={14} />
          </button>
        </div>
      </div>
      <div className="console-body">
        {consoleLogs.length === 0 ? (
          <div style={{ padding: 14, color: "var(--text-muted)" }}>
            No network requests logged yet.
          </div>
        ) : (
          consoleLogs.map((log) => {
            const isOpen = expandedId === log.id;
            return (
              <div key={log.id} className="console-row">
                <div
                  style={{ display: "flex", gap: 10, cursor: "pointer", alignItems: "center" }}
                  onClick={() => setExpandedId(isOpen ? null : log.id)}
                >
                  <span style={{ color: "var(--text-muted)" }}>{log.timestamp}</span>
                  <span className={`method-badge method-${log.method}`}>{log.method}</span>
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {log.url}
                  </span>
                  {log.error ? (
                    <span className="status-err">ERR: {log.error}</span>
                  ) : (
                    <>
                      <span className={log.status && log.status < 300 ? "status-ok" : "status-err"}>
                        {log.status} {log.statusText}
                      </span>
                      <span style={{ color: "var(--text-muted)" }}>{log.durationMs} ms</span>
                    </>
                  )}
                </div>
                {isOpen && !log.error && (
                  <div style={{ marginTop: 8, paddingLeft: 16, color: "var(--text-secondary)" }}>
                    <div>
                      <strong>Request Headers:</strong>{" "}
                      {log.requestHeaders.map((h) => `${h.key}: ${h.value}`).join(" | ") || "none"}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <strong>Response Headers:</strong>{" "}
                      {log.responseHeaders.map((h) => `${h.key}: ${h.value}`).join(" | ") || "none"}
                    </div>
                    {log.responseBodyPreview && (
                      <pre
                        style={{
                          marginTop: 6,
                          padding: 6,
                          background: "var(--bg-primary)",
                          borderRadius: 4,
                          maxHeight: 100,
                          overflow: "auto",
                        }}
                      >
                        {log.responseBodyPreview}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

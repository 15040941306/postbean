import React, { useState } from "react";
import { Save, Send, Sparkles } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { type ApiRequest, type AuthConfig, type KeyValue, uid } from "../types";
import { KeyValueTable } from "./KeyValueTable";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function parseParamsFromUrl(url: string): KeyValue[] {
  const qIdx = url.indexOf("?");
  if (qIdx === -1) return [];
  const qs = url.slice(qIdx + 1);
  if (!qs) return [];
  return qs.split("&").map((pair) => {
    const eq = pair.indexOf("=");
    const key = eq === -1 ? pair : pair.slice(0, eq);
    const val = eq === -1 ? "" : pair.slice(eq + 1);
    return {
      id: uid(),
      key: decodeSafe(key),
      value: decodeSafe(val),
      description: "",
      enabled: true,
      fieldType: "text",
    };
  });
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function syncUrlWithParams(url: string, params: KeyValue[]): string {
  const base = url.includes("?") ? url.slice(0, url.indexOf("?")) : url;
  const active = params.filter((p) => p.enabled && (p.key !== "" || p.value !== ""));
  if (active.length === 0) return base;
  const qs = active.map((p) => `${p.key}=${p.value}`).join("&");
  return `${base}?${qs}`;
}

export const RequestPane: React.FC<{
  request: ApiRequest;
  loading: boolean;
  dirty: boolean;
}> = ({ request, loading, dirty }) => {
  const { workspace, updateActiveRequest, saveActiveRequest, sendActiveRequest, showToast } =
    useAppStore();
  const defaultProtocol = workspace.settings.defaultProtocol || "https";

  const [subTab, setSubTab] = useState<
    "params" | "auth" | "headers" | "body" | "scripts" | "settings"
  >("params");
  const [scriptTab, setScriptTab] = useState<"pre" | "post">("pre");
  const [showAutoHeaders, setShowAutoHeaders] = useState(false);

  const activeParamsCount = request.params.filter((p) => p.enabled && p.key).length;
  const activeHeadersCount = request.headers.filter((h) => h.enabled && h.key).length;

  const handleUrlChange = (newUrl: string) => {
    const parsed = parseParamsFromUrl(newUrl);
    updateActiveRequest((r) => ({ ...r, url: newUrl, params: parsed }));
  };

  const handleParamsChange = (nextParams: KeyValue[]) => {
    updateActiveRequest((r) => ({
      ...r,
      params: nextParams,
      url: syncUrlWithParams(r.url, nextParams),
    }));
  };

  const handleBeautifyJson = () => {
    try {
      const parsed = JSON.parse(request.body.raw);
      updateActiveRequest((r) => ({
        ...r,
        body: { ...r.body, raw: JSON.stringify(parsed, null, 2) },
      }));
    } catch {
      showToast("Body is not valid JSON");
    }
  };

  const handleAuthTypeChange = (nextType: AuthConfig["type"]) => {
    let nextAuth: AuthConfig = { type: "none" };
    if (nextType === "inherit") nextAuth = { type: "inherit" };
    else if (nextType === "bearer") nextAuth = { type: "bearer", token: "" };
    else if (nextType === "basic") nextAuth = { type: "basic", username: "", password: "" };
    else if (nextType === "apiKey")
      nextAuth = { type: "apiKey", key: "X-API-Key", value: "", addTo: "header" };
    updateActiveRequest((r) => ({ ...r, auth: nextAuth }));
  };

  return (
    <section className="request-pane">
      {/* Breadcrumb / Name / Save */}
      <div className="req-header-row">
        <input
          className="req-name-input"
          value={request.name}
          onChange={(e) => updateActiveRequest((r) => ({ ...r, name: e.target.value }))}
          placeholder="Request name"
        />
        <div style={{ display: "flex", gap: 6 }}>
          <button
            className="btn"
            onClick={saveActiveRequest}
            title="Save Request (⌘S)"
          >
            <Save size={13} />
            <span>{dirty ? "Save *" : "Save"}</span>
          </button>
        </div>
      </div>

      {/* Composite URL Bar + Send */}
      <div className="url-bar-row">
        <div className="url-composite">
          <select
            className={`method-select method-${request.method}`}
            value={request.method}
            onChange={(e) => updateActiveRequest((r) => ({ ...r, method: e.target.value }))}
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <input
            className="url-input"
            value={request.url}
            onChange={(e) => handleUrlChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendActiveRequest();
              }
            }}
            placeholder={`Enter URL (default: ${defaultProtocol}://, supports {{variables}})`}
          />
        </div>
        <button
          className="btn btn-primary btn-send"
          disabled={loading}
          onClick={sendActiveRequest}
          title="Send Request (⌘↵)"
        >
          <Send size={14} />
          <span>{loading ? "Sending..." : "Send"}</span>
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="sub-tabs">
        <button
          className={`sub-tab ${subTab === "params" ? "active" : ""}`}
          onClick={() => setSubTab("params")}
        >
          Params {activeParamsCount > 0 && <span className="count-pill">({activeParamsCount})</span>}
        </button>
        <button
          className={`sub-tab ${subTab === "auth" ? "active" : ""}`}
          onClick={() => setSubTab("auth")}
        >
          Authorization{" "}
          {request.auth.type !== "none" && <span className="count-pill">●</span>}
        </button>
        <button
          className={`sub-tab ${subTab === "headers" ? "active" : ""}`}
          onClick={() => setSubTab("headers")}
        >
          Headers{" "}
          {activeHeadersCount > 0 && <span className="count-pill">({activeHeadersCount})</span>}
        </button>
        <button
          className={`sub-tab ${subTab === "body" ? "active" : ""}`}
          onClick={() => setSubTab("body")}
        >
          Body {request.body.mode !== "none" && <span className="count-pill">●</span>}
        </button>
        <button
          className={`sub-tab ${subTab === "scripts" ? "active" : ""}`}
          onClick={() => setSubTab("scripts")}
        >
          Scripts{" "}
          {(request.preRequestScript || request.postResponseScript) && (
            <span className="count-pill">●</span>
          )}
        </button>
        <button
          className={`sub-tab ${subTab === "settings" ? "active" : ""}`}
          onClick={() => setSubTab("settings")}
        >
          Settings
        </button>
      </div>

      {/* Sub-tab Body */}
      <div className="pane-content">
        {subTab === "params" && (
          <div>
            <div style={{ marginBottom: 8, color: "var(--text-secondary)", fontWeight: 600 }}>
              Query Params
            </div>
            <KeyValueTable
              rows={request.params}
              onChange={handleParamsChange}
              keyPlaceholder="Key"
              valuePlaceholder="Value"
            />
          </div>
        )}

        {subTab === "auth" && (
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
            <div style={{ width: 220 }}>
              <div style={{ marginBottom: 6, color: "var(--text-secondary)", fontWeight: 600 }}>
                Auth Type
              </div>
              <select
                className="env-select"
                style={{ width: "100%", height: 32 }}
                value={request.auth.type}
                onChange={(e) => handleAuthTypeChange(e.target.value as AuthConfig["type"])}
              >
                <option value="none">No Auth</option>
                <option value="inherit">Inherit auth from parent</option>
                <option value="bearer">Bearer Token</option>
                <option value="basic">Basic Auth</option>
                <option value="apiKey">API Key</option>
              </select>
            </div>

            <div style={{ flex: 1, minWidth: 260 }}>
              {request.auth.type === "none" && (
                <div style={{ color: "var(--text-muted)", paddingTop: 22 }}>
                  This request does not use any authorization.
                </div>
              )}
              {request.auth.type === "inherit" && (
                <div style={{ color: "var(--text-muted)", paddingTop: 22 }}>
                  Inherits authorization from parent collection or folder.
                </div>
              )}
              {request.auth.type === "bearer" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <label style={{ color: "var(--text-secondary)" }}>Token</label>
                  <input
                    className="code-textarea"
                    style={{ minHeight: 34, height: 34, padding: "6px 10px" }}
                    value={request.auth.token}
                    onChange={(e) =>
                      updateActiveRequest((r) => ({
                        ...r,
                        auth: { type: "bearer", token: e.target.value },
                      }))
                    }
                    placeholder="Token (supports {{token}})"
                  />
                </div>
              )}
              {request.auth.type === "basic" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", marginBottom: 4, color: "var(--text-secondary)" }}>
                      Username
                    </label>
                    <input
                      className="code-textarea"
                      style={{ minHeight: 34, height: 34, padding: "6px 10px" }}
                      value={request.auth.username}
                      onChange={(e) =>
                        updateActiveRequest((r) => ({
                          ...r,
                          auth: {
                            type: "basic",
                            username: e.target.value,
                            password: r.auth.type === "basic" ? r.auth.password : "",
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", marginBottom: 4, color: "var(--text-secondary)" }}>
                      Password
                    </label>
                    <input
                      type="password"
                      className="code-textarea"
                      style={{ minHeight: 34, height: 34, padding: "6px 10px" }}
                      value={request.auth.password}
                      onChange={(e) =>
                        updateActiveRequest((r) => ({
                          ...r,
                          auth: {
                            type: "basic",
                            username: r.auth.type === "basic" ? r.auth.username : "",
                            password: e.target.value,
                          },
                        }))
                      }
                    />
                  </div>
                </div>
              )}
              {request.auth.type === "apiKey" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", marginBottom: 4, color: "var(--text-secondary)" }}>
                      Key
                    </label>
                    <input
                      className="code-textarea"
                      style={{ minHeight: 34, height: 34, padding: "6px 10px" }}
                      value={request.auth.key}
                      onChange={(e) =>
                        updateActiveRequest((r) => ({
                          ...r,
                          auth:
                            r.auth.type === "apiKey"
                              ? { ...r.auth, key: e.target.value }
                              : r.auth,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", marginBottom: 4, color: "var(--text-secondary)" }}>
                      Value
                    </label>
                    <input
                      className="code-textarea"
                      style={{ minHeight: 34, height: 34, padding: "6px 10px" }}
                      value={request.auth.value}
                      onChange={(e) =>
                        updateActiveRequest((r) => ({
                          ...r,
                          auth:
                            r.auth.type === "apiKey"
                              ? { ...r.auth, value: e.target.value }
                              : r.auth,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", marginBottom: 4, color: "var(--text-secondary)" }}>
                      Add to
                    </label>
                    <select
                      className="env-select"
                      value={request.auth.addTo}
                      onChange={(e) =>
                        updateActiveRequest((r) => ({
                          ...r,
                          auth:
                            r.auth.type === "apiKey"
                              ? { ...r.auth, addTo: e.target.value as "header" | "query" }
                              : r.auth,
                        }))
                      }
                    >
                      <option value="header">Header</option>
                      <option value="query">Query Params</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === "headers" && (
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
              }}
            >
              <span style={{ color: "var(--text-secondary)", fontWeight: 600 }}>Headers</span>
              <button
                className="btn"
                style={{ height: 22, fontSize: 11 }}
                onClick={() => setShowAutoHeaders(!showAutoHeaders)}
              >
                {showAutoHeaders ? "Hide" : "Show"} auto-generated headers (2)
              </button>
            </div>
            {showAutoHeaders && (
              <table className="kv-table" style={{ marginBottom: 10, opacity: 0.72 }}>
                <tbody>
                  <tr>
                    <td className="kv-check-cell">✓</td>
                    <td style={{ padding: "0 8px", width: "28%" }}>User-Agent</td>
                    <td style={{ padding: "0 8px", width: "36%" }}>PostbeanRuntime/0.1.1</td>
                    <td style={{ padding: "0 8px", color: "var(--text-muted)" }}>Auto-generated</td>
                  </tr>
                  <tr>
                    <td className="kv-check-cell">✓</td>
                    <td style={{ padding: "0 8px" }}>Accept</td>
                    <td style={{ padding: "0 8px" }}>*/*</td>
                    <td style={{ padding: "0 8px", color: "var(--text-muted)" }}>Auto-generated</td>
                  </tr>
                </tbody>
              </table>
            )}
            <KeyValueTable
              rows={request.headers}
              onChange={(next) => updateActiveRequest((r) => ({ ...r, headers: next }))}
              keyPlaceholder="Header"
              valuePlaceholder="Value"
            />
          </div>
        )}

        {subTab === "body" && (
          <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
            <div className="body-modes">
              <div className="body-radios">
                {(
                  ["none", "form-data", "urlencoded", "raw", "binary", "graphql"] as const
                ).map((mode) => (
                  <label key={mode} className={request.body.mode === mode ? "active" : ""}>
                    <input
                      type="radio"
                      name={`body-mode-${request.id}`}
                      checked={request.body.mode === mode}
                      onChange={() =>
                        updateActiveRequest((r) => ({
                          ...r,
                          body: { ...r.body, mode },
                        }))
                      }
                    />
                    <span>{mode === "urlencoded" ? "x-www-form-urlencoded" : mode}</span>
                  </label>
                ))}
              </div>

              {request.body.mode === "raw" && (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <select
                    className="env-select"
                    value={request.body.rawLanguage}
                    onChange={(e) =>
                      updateActiveRequest((r) => ({
                        ...r,
                        body: {
                          ...r.body,
                          rawLanguage: e.target.value as ApiRequest["body"]["rawLanguage"],
                        },
                      }))
                    }
                  >
                    <option value="json">JSON</option>
                    <option value="text">Text</option>
                    <option value="javascript">JavaScript</option>
                    <option value="html">HTML</option>
                    <option value="xml">XML</option>
                  </select>
                  {request.body.rawLanguage === "json" && (
                    <button
                      className="btn"
                      style={{ height: 26, fontSize: 11 }}
                      onClick={handleBeautifyJson}
                    >
                      <Sparkles size={12} />
                      <span>Beautify</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {request.body.mode === "none" && (
              <div className="empty-state">This request does not have a body</div>
            )}

            {request.body.mode === "raw" && (
              <textarea
                className="code-textarea"
                style={{ flex: 1 }}
                value={request.body.raw}
                onChange={(e) =>
                  updateActiveRequest((r) => ({
                    ...r,
                    body: { ...r.body, raw: e.target.value },
                  }))
                }
                placeholder='{"key": "value"}'
                spellCheck={false}
              />
            )}

            {request.body.mode === "urlencoded" && (
              <KeyValueTable
                rows={request.body.urlencoded}
                onChange={(next) =>
                  updateActiveRequest((r) => ({
                    ...r,
                    body: { ...r.body, urlencoded: next },
                  }))
                }
              />
            )}

            {request.body.mode === "form-data" && (
              <KeyValueTable
                rows={request.body.formData}
                onChange={(next) =>
                  updateActiveRequest((r) => ({
                    ...r,
                    body: { ...r.body, formData: next },
                  }))
                }
                allowFileType
              />
            )}

            {request.body.mode === "binary" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 480 }}>
                <label style={{ color: "var(--text-secondary)" }}>
                  Absolute path to binary file
                </label>
                <input
                  className="code-textarea"
                  style={{ minHeight: 34, height: 34, padding: "6px 10px" }}
                  value={request.body.binaryPath}
                  onChange={(e) =>
                    updateActiveRequest((r) => ({
                      ...r,
                      body: { ...r.body, binaryPath: e.target.value },
                    }))
                  }
                  placeholder="/path/to/payload.bin"
                />
              </div>
            )}

            {request.body.mode === "graphql" && (
              <div style={{ display: "flex", gap: 10, flex: 1, minHeight: 160 }}>
                <div style={{ flex: 2, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ color: "var(--text-secondary)", fontSize: 11 }}>QUERY</span>
                  <textarea
                    className="code-textarea"
                    style={{ flex: 1 }}
                    value={request.body.graphql.query}
                    onChange={(e) =>
                      updateActiveRequest((r) => ({
                        ...r,
                        body: {
                          ...r.body,
                          graphql: { ...r.body.graphql, query: e.target.value },
                        },
                      }))
                    }
                    placeholder="query { viewer { id name } }"
                    spellCheck={false}
                  />
                </div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ color: "var(--text-secondary)", fontSize: 11 }}>
                    GRAPHQL VARIABLES (JSON)
                  </span>
                  <textarea
                    className="code-textarea"
                    style={{ flex: 1 }}
                    value={request.body.graphql.variables}
                    onChange={(e) =>
                      updateActiveRequest((r) => ({
                        ...r,
                        body: {
                          ...r.body,
                          graphql: { ...r.body.graphql, variables: e.target.value },
                        },
                      }))
                    }
                    placeholder="{}"
                    spellCheck={false}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === "scripts" && (
          <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 8 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button
                className={`btn ${scriptTab === "pre" ? "btn-primary" : ""}`}
                onClick={() => setScriptTab("pre")}
              >
                Pre-request
              </button>
              <button
                className={`btn ${scriptTab === "post" ? "btn-primary" : ""}`}
                onClick={() => setScriptTab("post")}
              >
                Post-response
              </button>
              <div style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
                {scriptTab === "post" ? (
                  <>
                    <button
                      className="btn"
                      style={{ height: 22, fontSize: 10.5 }}
                      onClick={() =>
                        updateActiveRequest((r) => ({
                          ...r,
                          postResponseScript:
                            (r.postResponseScript ? r.postResponseScript + "\n" : "") +
                            `pm.test("Status code is 200", function () {\n  pm.response.to.have.status(200);\n});`,
                        }))
                      }
                    >
                      + Status 200
                    </button>
                    <button
                      className="btn"
                      style={{ height: 22, fontSize: 10.5 }}
                      onClick={() =>
                        updateActiveRequest((r) => ({
                          ...r,
                          postResponseScript:
                            (r.postResponseScript ? r.postResponseScript + "\n" : "") +
                            `pm.test("Response time < 500ms", function () {\n  pm.expect(pm.response.responseTime).to.be.below(500);\n});`,
                        }))
                      }
                    >
                      + Time &lt; 500ms
                    </button>
                  </>
                ) : (
                  <button
                    className="btn"
                    style={{ height: 22, fontSize: 10.5 }}
                    onClick={() =>
                      updateActiveRequest((r) => ({
                        ...r,
                        preRequestScript:
                          (r.preRequestScript ? r.preRequestScript + "\n" : "") +
                          `pm.environment.set("reqTs", Date.now());`,
                      }))
                    }
                  >
                    + Set Env Var
                  </button>
                )}
              </div>
            </div>
            <textarea
              className="code-textarea"
              style={{ flex: 1 }}
              value={scriptTab === "pre" ? request.preRequestScript : request.postResponseScript}
              onChange={(e) =>
                updateActiveRequest((r) =>
                  scriptTab === "pre"
                    ? { ...r, preRequestScript: e.target.value }
                    : { ...r, postResponseScript: e.target.value }
                )
              }
              placeholder={
                scriptTab === "pre"
                  ? "// Pre-request script (executed in Rust Boa JS engine)\n// pm.environment.set('key', 'value');"
                  : "// Post-response test script (executed in Rust Boa JS engine)\n// pm.test('Status code is 200', () => { pm.response.to.have.status(200); });"
              }
              spellCheck={false}
            />
          </div>
        )}

        {subTab === "settings" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 520 }}>
            <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Automatically follow redirects</span>
              <input
                type="checkbox"
                checked={request.settings.followRedirects}
                onChange={(e) =>
                  updateActiveRequest((r) => ({
                    ...r,
                    settings: { ...r.settings, followRedirects: e.target.checked },
                  }))
                }
              />
            </label>
            <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Enable SSL certificate verification</span>
              <input
                type="checkbox"
                checked={request.settings.verifySsl}
                onChange={(e) =>
                  updateActiveRequest((r) => ({
                    ...r,
                    settings: { ...r.settings, verifySsl: e.target.checked },
                  }))
                }
              />
            </label>
            <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Maximum number of redirects</span>
              <input
                type="number"
                className="env-select"
                style={{ width: 90 }}
                value={request.settings.maxRedirects}
                onChange={(e) =>
                  updateActiveRequest((r) => ({
                    ...r,
                    settings: { ...r.settings, maxRedirects: Number(e.target.value) || 0 },
                  }))
                }
              />
            </label>
            <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Request timeout (ms)</span>
              <input
                type="number"
                className="env-select"
                style={{ width: 110 }}
                value={request.settings.timeoutMs}
                onChange={(e) =>
                  updateActiveRequest((r) => ({
                    ...r,
                    settings: { ...r.settings, timeoutMs: Number(e.target.value) || 0 },
                  }))
                }
              />
            </label>
          </div>
        )}
      </div>
    </section>
  );
};

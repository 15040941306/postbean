import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Download, Rocket, XCircle } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import type { HttpResponseData } from "../types";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function highlightJson(prettyJson: string): React.ReactNode[] {
  const tokenRe =
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(prettyJson)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(prettyJson.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = "json-number";
    if (token.startsWith('"')) {
      cls = token.endsWith(":") ? "json-key" : "json-string";
    } else if (token === "true" || token === "false") {
      cls = "json-bool";
    } else if (token === "null") {
      cls = "json-null";
    }
    nodes.push(
      <span key={idx++} className={cls}>
        {token}
      </span>
    );
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < prettyJson.length) {
    nodes.push(prettyJson.slice(lastIndex));
  }
  return nodes;
}

export const ResponsePane: React.FC<{
  response?: HttpResponseData;
  loading: boolean;
  error?: string;
}> = ({ response, loading, error }) => {
  const { showToast } = useAppStore();
  const [tab, setTab] = useState<"body" | "cookies" | "headers" | "tests">("body");
  const [bodyMode, setBodyMode] = useState<"pretty" | "raw" | "preview">("pretty");

  const formattedBody = useMemo(() => {
    if (!response || response.isBinary) return { isJson: false, text: response?.body || "" };
    try {
      const parsed = JSON.parse(response.body);
      return { isJson: true, text: JSON.stringify(parsed, null, 2) };
    } catch {
      return { isJson: false, text: response.body };
    }
  }, [response]);

  if (loading) {
    return (
      <section className="response-pane">
        <div className="empty-state">
          <div style={{ fontSize: 14, color: "var(--text-primary)", fontWeight: 600 }}>
            Sending request...
          </div>
          <span style={{ fontSize: 11 }}>Executing via Rust HTTP engine</span>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="response-pane">
        <div className="empty-state">
          <AlertCircle size={32} color="var(--status-4xx)" />
          <div style={{ fontSize: 14, color: "var(--text-primary)", fontWeight: 600 }}>
            Could not send request
          </div>
          <div
            style={{
              maxWidth: 520,
              color: "var(--status-4xx)",
              background: "var(--bg-secondary)",
              padding: "8px 12px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              fontFamily: "monospace",
            }}
          >
            {error}
          </div>
        </div>
      </section>
    );
  }

  if (!response) {
    return (
      <section className="response-pane">
        <div className="resp-meta-bar">
          <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Response</span>
        </div>
        <div className="empty-state">
          <Rocket size={38} color="var(--text-muted)" />
          <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>
            Enter the URL and click Send to get a response
          </div>
          <div style={{ display: "flex", gap: 16, fontSize: 11 }}>
            <span>Send Request <span className="kbd-hint">⌘↵</span></span>
            <span>Save <span className="kbd-hint">⌘S</span></span>
            <span>New Tab <span className="kbd-hint">⌘T</span></span>
          </div>
        </div>
      </section>
    );
  }

  const statusCls =
    response.status < 300
      ? "status-ok"
      : response.status < 400
        ? "status-warn"
        : "status-err";

  const copyBody = async () => {
    await navigator.clipboard.writeText(formattedBody.text);
    showToast("Response body copied");
  };

  const downloadBody = () => {
    const blob = new Blob([formattedBody.text], {
      type: response.contentType || "text/plain",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = formattedBody.isJson ? "response.json" : "response.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="response-pane">
      {/* Response Tabs + Metadata */}
      <div className="resp-meta-bar">
        <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
          <button
            className={`sub-tab ${tab === "body" ? "active" : ""}`}
            onClick={() => setTab("body")}
          >
            Body
          </button>
          <button
            className={`sub-tab ${tab === "cookies" ? "active" : ""}`}
            onClick={() => setTab("cookies")}
          >
            Cookies{" "}
            {response.cookies.length > 0 && (
              <span className="count-pill">({response.cookies.length})</span>
            )}
          </button>
          <button
            className={`sub-tab ${tab === "headers" ? "active" : ""}`}
            onClick={() => setTab("headers")}
          >
            Headers <span className="count-pill">({response.headers.length})</span>
          </button>
          <button
            className={`sub-tab ${tab === "tests" ? "active" : ""}`}
            onClick={() => setTab("tests")}
          >
            Test Results{" "}
            {response.testResults && response.testResults.length > 0 && (
              <span
                className="count-pill"
                style={{
                  color: response.testResults.every((t) => t.passed)
                    ? "var(--status-2xx)"
                    : "var(--status-4xx)",
                }}
              >
                ({response.testResults.filter((t) => t.passed).length}/
                {response.testResults.length})
              </span>
            )}
          </button>
        </div>

        <div className="resp-stats">
          <span>
            <span className="resp-stat-label">Status:</span>
            <span className={statusCls}>
              {response.status} {response.statusText}
            </span>
          </span>
          <span>
            <span className="resp-stat-label">Time:</span>
            <span className="status-ok">{response.durationMs} ms</span>
          </span>
          <span
            title={`Body: ${formatBytes(response.sizeBytes)} | Headers: ${formatBytes(response.headerSizeBytes)}`}
          >
            <span className="resp-stat-label">Size:</span>
            <span className="status-ok">
              {formatBytes(response.sizeBytes + response.headerSizeBytes)}
            </span>
          </span>
        </div>
      </div>

      {/* Response Content */}
      <div className="pane-content" style={{ display: "flex", flexDirection: "column" }}>
        {tab === "body" && (
          <>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
              }}
            >
              <div style={{ display: "flex", gap: 4 }}>
                {(["pretty", "raw", "preview"] as const).map((m) => (
                  <button
                    key={m}
                    className={`btn ${bodyMode === m ? "btn-primary" : ""}`}
                    style={{ height: 24, padding: "0 10px", fontSize: 11 }}
                    onClick={() => setBodyMode(m)}
                  >
                    {m[0].toUpperCase() + m.slice(1)}
                  </button>
                ))}
                {response.contentType && (
                  <span
                    style={{
                      marginLeft: 8,
                      color: "var(--text-muted)",
                      fontSize: 11,
                      alignSelf: "center",
                    }}
                  >
                    {response.contentType}
                  </span>
                )}
              </div>

              <div style={{ display: "flex", gap: 4 }}>
                <button className="btn-icon" title="Copy Response" onClick={copyBody}>
                  <Copy size={13} />
                </button>
                <button className="btn-icon" title="Save Response to File" onClick={downloadBody}>
                  <Download size={13} />
                </button>
              </div>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
              {response.isBinary ? (
                response.contentType.startsWith("image/") ? (
                  <div className="code-viewer" style={{ textAlign: "center" }}>
                    <img
                      src={`data:${response.contentType};base64,${response.body}`}
                      alt="Response preview"
                      style={{ maxWidth: "100%", maxHeight: "100%" }}
                    />
                  </div>
                ) : (
                  <div className="empty-state">
                    Binary response ({formatBytes(response.sizeBytes)}) — {response.contentType}
                  </div>
                )
              ) : bodyMode === "preview" ? (
                <iframe
                  title="HTML Preview"
                  sandbox=""
                  srcDoc={response.body}
                  style={{
                    width: "100%",
                    height: "100%",
                    border: "1px solid var(--border)",
                    borderRadius: 4,
                    background: "#fff",
                  }}
                />
              ) : bodyMode === "raw" ? (
                <pre className="code-viewer">{response.body}</pre>
              ) : (
                <pre className="code-viewer">
                  {formattedBody.isJson
                    ? highlightJson(formattedBody.text)
                    : formattedBody.text}
                </pre>
              )}
            </div>
          </>
        )}

        {tab === "headers" && (
          <table className="kv-table">
            <thead>
              <tr>
                <th style={{ width: "35%" }}>Key</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {response.headers.map((h, i) => (
                <tr key={`${h.key}-${i}`}>
                  <td style={{ padding: "4px 8px", fontWeight: 500 }}>{h.key}</td>
                  <td style={{ padding: "4px 8px", fontFamily: "monospace", wordBreak: "break-all" }}>
                    {h.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === "cookies" &&
          (response.cookies.length === 0 ? (
            <div className="empty-state">No cookies were returned in this response.</div>
          ) : (
            <table className="kv-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Value</th>
                  <th>Domain</th>
                  <th>Path</th>
                  <th>Expires</th>
                  <th>HttpOnly</th>
                  <th>Secure</th>
                </tr>
              </thead>
              <tbody>
                {response.cookies.map((c) => (
                  <tr key={c.id}>
                    <td style={{ padding: "4px 8px" }}>{c.name}</td>
                    <td style={{ padding: "4px 8px", fontFamily: "monospace" }}>{c.value}</td>
                    <td style={{ padding: "4px 8px" }}>{c.domain}</td>
                    <td style={{ padding: "4px 8px" }}>{c.path}</td>
                    <td style={{ padding: "4px 8px" }}>{c.expires || "Session"}</td>
                    <td style={{ padding: "4px 8px" }}>{c.httpOnly ? "true" : "false"}</td>
                    <td style={{ padding: "4px 8px" }}>{c.secure ? "true" : "false"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}

        {tab === "tests" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {response.scriptError && (
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: 4,
                  border: "1px solid var(--status-4xx)",
                  color: "var(--status-4xx)",
                  background: "var(--bg-secondary)",
                  fontFamily: "monospace",
                }}
              >
                {response.scriptError}
              </div>
            )}

            {!response.testResults || response.testResults.length === 0 ? (
              <div className="empty-state">
                <span>No test results for this request.</span>
                <span style={{ fontSize: 11 }}>
                  Add pm.test() assertions in the Scripts → Post-response tab and click Send.
                </span>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {response.testResults.map((t, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "7px 10px",
                      borderRadius: 4,
                      background: "var(--bg-secondary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    {t.passed ? (
                      <CheckCircle2 size={14} color="var(--status-2xx)" />
                    ) : (
                      <XCircle size={14} color="var(--status-4xx)" />
                    )}
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 3,
                        background: t.passed
                          ? "rgba(107, 221, 154, 0.16)"
                          : "rgba(247, 154, 142, 0.16)",
                      }}
                      className={t.passed ? "status-ok" : "status-err"}
                    >
                      {t.passed ? "PASS" : "FAIL"}
                    </span>
                    <span style={{ fontWeight: 500 }}>{t.name}</span>
                    {t.error && (
                      <span
                        style={{
                          marginLeft: "auto",
                          color: "var(--status-4xx)",
                          fontFamily: "monospace",
                          fontSize: 11,
                        }}
                      >
                        {t.error}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {response.scriptLogs && response.scriptLogs.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 4 }}>
                  Script Console Output
                </div>
                <pre className="code-viewer" style={{ maxHeight: 120 }}>
                  {response.scriptLogs.join("\n")}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

import React, { useState } from "react";
import { CheckCircle2, Download, Play, XCircle } from "lucide-react";
import { apiRunCollection } from "../api/tauri";
import { useAppStore } from "../store/useAppStore";
import type { RunnerSummary } from "../types";

export const RunnerTab: React.FC<{ collectionId: string }> = ({ collectionId }) => {
  const { workspace, refreshWorkspace, showToast } = useAppStore();
  const collection = workspace.collections.find((c) => c.id === collectionId);

  const [iterations, setIterations] = useState(1);
  const [delayMs, setDelayMs] = useState(0);
  const [stopOnError, setStopOnError] = useState(false);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<RunnerSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!collection) {
    return <div className="empty-state">Collection not found.</div>;
  }

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await apiRunCollection({
        collectionId: collection.id,
        iterations,
        delayMs,
        stopOnError,
        activeEnvironmentId: workspace.activeEnvironmentId,
      });
      setSummary(res);
      await refreshWorkspace();
      showToast(
        `Run finished: ${res.passedTests} passed, ${res.failedTests} failed`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const exportReport = () => {
    if (!summary) return;
    const blob = new Blob([JSON.stringify(summary, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${collection.name.replace(/\s+/g, "_")}_run_report.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Header Controls */}
      <div
        style={{
          padding: "12px 16px",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
          background: "var(--bg-secondary)",
        }}
      >
        <div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            Collection Runner — {collection.name}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
            Executes all requests sequentially with Pre-request & Post-response pm.test() scripts
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "var(--text-secondary)" }}>Iterations</span>
            <input
              type="number"
              min={1}
              max={50}
              className="env-select"
              style={{ width: 64 }}
              value={iterations}
              onChange={(e) => setIterations(Math.max(1, Number(e.target.value) || 1))}
            />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "var(--text-secondary)" }}>Delay (ms)</span>
            <input
              type="number"
              min={0}
              max={10000}
              className="env-select"
              style={{ width: 78 }}
              value={delayMs}
              onChange={(e) => setDelayMs(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={stopOnError}
              onChange={(e) => setStopOnError(e.target.checked)}
            />
            <span>Stop on error</span>
          </label>

          <button
            className="btn btn-primary"
            style={{ height: 32, padding: "0 16px" }}
            disabled={running}
            onClick={handleRun}
          >
            <Play size={13} />
            <span>{running ? "Running..." : `Run ${collection.name}`}</span>
          </button>
        </div>
      </div>

      {/* Results Body */}
      <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        {error && (
          <div
            style={{
              padding: 12,
              marginBottom: 12,
              borderRadius: 6,
              background: "var(--bg-secondary)",
              border: "1px solid var(--status-4xx)",
              color: "var(--status-4xx)",
            }}
          >
            {error}
          </div>
        )}

        {!summary ? (
          <div className="empty-state">
            <span>Configure iterations and click Run to execute this collection.</span>
          </div>
        ) : (
          <>
            {/* Summary Strip */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "12px 16px",
                marginBottom: 14,
                borderRadius: 6,
                background: "var(--bg-secondary)",
                border: "1px solid var(--border)",
              }}
            >
              <div style={{ display: "flex", gap: 24 }}>
                <div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Requests</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{summary.totalRequests}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Passed Tests</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }} className="status-ok">
                    {summary.passedTests}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Failed Tests</div>
                  <div
                    style={{ fontSize: 18, fontWeight: 700 }}
                    className={summary.failedTests > 0 ? "status-err" : "status-ok"}
                  >
                    {summary.failedTests}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Total Time</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{summary.totalDurationMs} ms</div>
                </div>
              </div>

              <button className="btn" onClick={exportReport}>
                <Download size={13} />
                <span>Export Results</span>
              </button>
            </div>

            {/* Per-request rows */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {summary.results.map((item, idx) => (
                <div
                  key={`${item.requestId}-${item.iteration}-${idx}`}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    padding: "10px 12px",
                    background: "var(--bg-secondary)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ color: "var(--text-muted)", fontSize: 11 }}>
                      #{item.iteration}
                    </span>
                    <span className={`method-badge method-${item.method}`}>{item.method}</span>
                    <strong style={{ fontSize: 12.5 }}>{item.requestName}</strong>
                    <span
                      style={{
                        flex: 1,
                        color: "var(--text-secondary)",
                        fontFamily: "monospace",
                        fontSize: 11,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.url}
                    </span>
                    {item.status ? (
                      <span
                        className={item.status < 300 ? "status-ok" : "status-err"}
                        style={{ fontSize: 11.5 }}
                      >
                        {item.status} {item.statusText}
                      </span>
                    ) : (
                      <span className="status-err">ERR</span>
                    )}
                    <span style={{ color: "var(--text-muted)", fontSize: 11 }}>
                      {item.durationMs} ms
                    </span>
                  </div>

                  {item.error && (
                    <div style={{ marginTop: 6, color: "var(--status-4xx)", fontSize: 11.5 }}>
                      {item.error}
                    </div>
                  )}

                  {item.testResults.length > 0 && (
                    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                      {item.testResults.map((t, ti) => (
                        <div
                          key={ti}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 11.5,
                            paddingLeft: 12,
                          }}
                        >
                          {t.passed ? (
                            <CheckCircle2 size={13} color="var(--status-2xx)" />
                          ) : (
                            <XCircle size={13} color="var(--status-4xx)" />
                          )}
                          <span className={t.passed ? "status-ok" : "status-err"}>
                            {t.passed ? "PASS" : "FAIL"}
                          </span>
                          <span>{t.name}</span>
                          {t.error && (
                            <span style={{ color: "var(--status-4xx)", marginLeft: 6 }}>
                              — {t.error}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

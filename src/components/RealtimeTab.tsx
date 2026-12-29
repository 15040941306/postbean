import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ArrowDownLeft, ArrowUpRight, Plug, Send, Trash2, Unplug } from "lucide-react";
import {
  apiSseConnect,
  apiSseDisconnect,
  apiWsConnect,
  apiWsDisconnect,
  apiWsSend,
  isTauriRuntime,
} from "../api/tauri";
import { useAppStore } from "../store/useAppStore";
import { type KeyValue, type RealtimeEventPayload } from "../types";
import { KeyValueTable } from "./KeyValueTable";

export const RealtimeTab: React.FC<{
  protocol: "ws" | "sse";
  sessionId: string;
}> = ({ protocol, sessionId }) => {
  const defaultProtocol = useAppStore((s) => s.workspace.settings.defaultProtocol || "https");
  const [url, setUrl] = useState(
    protocol === "ws" ? "wss://echo.websocket.org" : "https://sse.dev/test"
  );
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [headers, setHeaders] = useState<KeyValue[]>([]);
  const [message, setMessage] = useState('{\n  "type": "ping",\n  "from": "postbean"\n}');
  const [events, setEvents] = useState<RealtimeEventPayload[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<"message" | "headers">("message");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    listen<RealtimeEventPayload>("realtime-event", (ev) => {
      if (ev.payload.sessionId !== sessionId) return;
      setEvents((prev) => [ev.payload, ...prev].slice(0, 500));
      if (ev.payload.kind === "connected") {
        setConnected(true);
        setConnecting(false);
      } else if (ev.payload.kind === "closed" || ev.payload.kind === "error") {
        setConnected(false);
        setConnecting(false);
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
      if (protocol === "ws") apiWsDisconnect(sessionId).catch(() => {});
      else apiSseDisconnect(sessionId).catch(() => {});
    };
  }, [sessionId, protocol]);

  const handleToggleConnect = async () => {
    setError(null);
    if (connected) {
      if (protocol === "ws") await apiWsDisconnect(sessionId);
      else await apiSseDisconnect(sessionId);
      setConnected(false);
      return;
    }

    setConnecting(true);
    try {
      const hdrPairs: [string, string][] = headers
        .filter((h) => h.enabled && h.key.trim())
        .map((h) => [h.key, h.value]);
      if (protocol === "ws") {
        await apiWsConnect(sessionId, url.trim(), hdrPairs);
      } else {
        await apiSseConnect(sessionId, url.trim(), hdrPairs);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setConnecting(false);
    }
  };

  const handleSend = async () => {
    if (!connected || protocol !== "ws") return;
    try {
      await apiWsSend(sessionId, message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* URL Bar */}
      <div className="url-bar-row" style={{ paddingTop: 10 }}>
        <div className="url-composite">
          <span
            style={{
              padding: "0 12px",
              fontWeight: 700,
              color: protocol === "ws" ? "var(--method-put)" : "var(--method-patch)",
              borderRight: "1px solid var(--border)",
              height: "100%",
              display: "flex",
              alignItems: "center",
            }}
          >
            {protocol === "ws" ? "WS" : "SSE"}
          </span>
          <input
            className="url-input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={
              protocol === "ws"
                ? `${defaultProtocol === "http" ? "ws" : "wss"}://...`
                : `${defaultProtocol}://.../events`
            }
          />
        </div>
        <button
          className={`btn btn-send ${connected ? "" : "btn-primary"}`}
          disabled={connecting}
          onClick={handleToggleConnect}
        >
          {connected ? <Unplug size={14} /> : <Plug size={14} />}
          <span>{connecting ? "Connecting..." : connected ? "Disconnect" : "Connect"}</span>
        </button>
      </div>

      {error && (
        <div style={{ padding: "0 14px 8px", color: "var(--status-4xx)" }}>{error}</div>
      )}

      {/* Composer / Headers */}
      <div className="sub-tabs">
        {protocol === "ws" && (
          <button
            className={`sub-tab ${activeSubTab === "message" ? "active" : ""}`}
            onClick={() => setActiveSubTab("message")}
          >
            Message
          </button>
        )}
        <button
          className={`sub-tab ${activeSubTab === "headers" ? "active" : ""}`}
          onClick={() => setActiveSubTab("headers")}
        >
          Headers
        </button>
      </div>

      <div
        style={{
          padding: "10px 14px",
          borderBottom: "1px solid var(--border)",
          minHeight: protocol === "ws" ? 150 : 100,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        {protocol === "ws" && activeSubTab === "message" ? (
          <>
            <textarea
              className="code-textarea"
              style={{ minHeight: 96 }}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              spellCheck={false}
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                className="btn btn-primary"
                disabled={!connected}
                onClick={handleSend}
              >
                <Send size={13} />
                <span>Send Message</span>
              </button>
            </div>
          </>
        ) : (
          <KeyValueTable rows={headers} onChange={setHeaders} keyPlaceholder="Header" />
        )}
      </div>

      {/* Live Message Stream */}
      <div
        style={{
          padding: "6px 14px",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "var(--bg-secondary)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong>Messages ({events.length})</strong>
          <span
            style={{
              fontSize: 11,
              color: connected ? "var(--status-2xx)" : "var(--text-muted)",
            }}
          >
            ● {connected ? "Connected" : "Disconnected"}
          </span>
        </div>
        <button className="btn" style={{ height: 24, fontSize: 11 }} onClick={() => setEvents([])}>
          <Trash2 size={12} /> Clear
        </button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", fontFamily: "monospace", fontSize: 12 }}>
        {events.length === 0 ? (
          <div className="empty-state">
            <span>Connect to start streaming {protocol.toUpperCase()} messages.</span>
          </div>
        ) : (
          events.map((ev, idx) => (
            <div
              key={`${ev.timestamp}-${idx}`}
              style={{
                padding: "7px 14px",
                borderBottom: "1px solid var(--border-subtle)",
                display: "flex",
                gap: 10,
                alignItems: "flex-start",
              }}
            >
              <span style={{ color: "var(--text-muted)", fontSize: 11, minWidth: 68 }}>
                {new Date(ev.timestamp).toLocaleTimeString()}
              </span>
              {ev.kind === "sent" ? (
                <ArrowUpRight size={14} color="var(--brand)" />
              ) : ev.kind === "message" ? (
                <ArrowDownLeft size={14} color="var(--status-2xx)" />
              ) : (
                <span style={{ fontSize: 10, color: "var(--text-muted)" }}>SYS</span>
              )}
              <div style={{ flex: 1, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                {ev.eventName && (
                  <span style={{ color: "var(--brand)", marginRight: 8 }}>[{ev.eventName}]</span>
                )}
                {ev.data}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

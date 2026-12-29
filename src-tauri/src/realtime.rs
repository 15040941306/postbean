use crate::http_client::{apply_default_protocol, has_url_scheme, normalize_default_protocol};
use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::{HeaderName, HeaderValue};
use tokio_tungstenite::tungstenite::Message;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RealtimeEventPayload {
    pub session_id: String,
    pub protocol: String, // "ws" | "sse"
    pub kind: String,     // "connected" | "message" | "sent" | "error" | "closed"
    pub data: String,
    pub event_name: Option<String>,
    pub timestamp: String,
}

pub struct WsSession {
    pub tx: mpsc::UnboundedSender<String>,
    pub task: JoinHandle<()>,
}

pub struct RealtimeManager {
    pub ws_sessions: Mutex<HashMap<String, WsSession>>,
    pub sse_sessions: Mutex<HashMap<String, JoinHandle<()>>>,
}

impl Default for RealtimeManager {
    fn default() -> Self {
        Self {
            ws_sessions: Mutex::new(HashMap::new()),
            sse_sessions: Mutex::new(HashMap::new()),
        }
    }
}

fn emit_event(app: &AppHandle, payload: RealtimeEventPayload) {
    let _ = app.emit("realtime-event", payload);
}

fn apply_ws_default_protocol(raw_url: &str, default_protocol: &str) -> String {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() || has_url_scheme(trimmed) {
        return trimmed.to_string();
    }
    let scheme = if normalize_default_protocol(default_protocol) == "http" {
        "ws"
    } else {
        "wss"
    };
    let without_slashes = trimmed.strip_prefix("//").unwrap_or(trimmed);
    format!("{}://{}", scheme, without_slashes)
}

pub async fn ws_connect(
    session_id: String,
    url: String,
    headers: Vec<(String, String)>,
    default_protocol: &str,
    manager: &RealtimeManager,
    app: AppHandle,
) -> Result<(), String> {
    ws_disconnect(&session_id, manager);

    let url = apply_ws_default_protocol(&url, default_protocol);

    let mut req = url
        .as_str()
        .into_client_request()
        .map_err(|e| format!("Invalid WebSocket URL '{}': {}", url, e))?;

    for (k, v) in headers {
        if let (Ok(name), Ok(val)) = (
            HeaderName::from_bytes(k.trim().as_bytes()),
            HeaderValue::from_str(&v),
        ) {
            req.headers_mut().insert(name, val);
        }
    }

    let (ws_stream, _) = tokio_tungstenite::connect_async(req)
        .await
        .map_err(|e| format!("WebSocket connection failed: {}", e))?;

    let (mut write, mut read) = ws_stream.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    emit_event(
        &app,
        RealtimeEventPayload {
            session_id: session_id.clone(),
            protocol: "ws".to_string(),
            kind: "connected".to_string(),
            data: format!("Connected to {}", url),
            event_name: None,
            timestamp: Utc::now().to_rfc3339(),
        },
    );

    let sid = session_id.clone();
    let task = tokio::spawn(async move {
        loop {
            tokio::select! {
                Some(outgoing) = rx.recv() => {
                    if let Err(e) = write.send(Message::Text(outgoing.clone().into())).await {
                        emit_event(&app, RealtimeEventPayload {
                            session_id: sid.clone(),
                            protocol: "ws".to_string(),
                            kind: "error".to_string(),
                            data: format!("Send failed: {}", e),
                            event_name: None,
                            timestamp: Utc::now().to_rfc3339(),
                        });
                        break;
                    }
                    emit_event(&app, RealtimeEventPayload {
                        session_id: sid.clone(),
                        protocol: "ws".to_string(),
                        kind: "sent".to_string(),
                        data: outgoing,
                        event_name: None,
                        timestamp: Utc::now().to_rfc3339(),
                    });
                }
                incoming = read.next() => {
                    match incoming {
                        Some(Ok(Message::Text(txt))) => {
                            emit_event(&app, RealtimeEventPayload {
                                session_id: sid.clone(),
                                protocol: "ws".to_string(),
                                kind: "message".to_string(),
                                data: txt.to_string(),
                                event_name: None,
                                timestamp: Utc::now().to_rfc3339(),
                            });
                        }
                        Some(Ok(Message::Binary(bin))) => {
                            emit_event(&app, RealtimeEventPayload {
                                session_id: sid.clone(),
                                protocol: "ws".to_string(),
                                kind: "message".to_string(),
                                data: format!("[Binary {} bytes]", bin.len()),
                                event_name: None,
                                timestamp: Utc::now().to_rfc3339(),
                            });
                        }
                        Some(Ok(Message::Close(_))) | None => {
                            emit_event(&app, RealtimeEventPayload {
                                session_id: sid.clone(),
                                protocol: "ws".to_string(),
                                kind: "closed".to_string(),
                                data: "Connection closed".to_string(),
                                event_name: None,
                                timestamp: Utc::now().to_rfc3339(),
                            });
                            break;
                        }
                        Some(Err(e)) => {
                            emit_event(&app, RealtimeEventPayload {
                                session_id: sid.clone(),
                                protocol: "ws".to_string(),
                                kind: "error".to_string(),
                                data: format!("WebSocket error: {}", e),
                                event_name: None,
                                timestamp: Utc::now().to_rfc3339(),
                            });
                            break;
                        }
                        _ => {}
                    }
                }
            }
        }
    });

    if let Ok(mut guard) = manager.ws_sessions.lock() {
        guard.insert(session_id, WsSession { tx, task });
    }
    Ok(())
}

pub fn ws_send(session_id: &str, message: String, manager: &RealtimeManager) -> Result<(), String> {
    let guard = manager
        .ws_sessions
        .lock()
        .map_err(|_| "WS lock poisoned".to_string())?;
    let session = guard
        .get(session_id)
        .ok_or_else(|| "WebSocket session is not connected".to_string())?;
    session
        .tx
        .send(message)
        .map_err(|e| format!("Failed to queue WebSocket message: {}", e))
}

pub fn ws_disconnect(session_id: &str, manager: &RealtimeManager) {
    if let Ok(mut guard) = manager.ws_sessions.lock() {
        if let Some(sess) = guard.remove(session_id) {
            sess.task.abort();
        }
    }
}

pub async fn sse_connect(
    session_id: String,
    url: String,
    headers: Vec<(String, String)>,
    default_protocol: &str,
    manager: &RealtimeManager,
    app: AppHandle,
) -> Result<(), String> {
    sse_disconnect(&session_id, manager);

    let url = apply_default_protocol(&url, default_protocol);

    let client = reqwest::Client::new();
    let mut req = client.get(&url).header("Accept", "text/event-stream");
    for (k, v) in headers {
        if !k.trim().is_empty() {
            req = req.header(k.trim(), v);
        }
    }

    let mut resp = req
        .send()
        .await
        .map_err(|e| format!("SSE connection failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("SSE endpoint returned HTTP {}", resp.status()));
    }

    emit_event(
        &app,
        RealtimeEventPayload {
            session_id: session_id.clone(),
            protocol: "sse".to_string(),
            kind: "connected".to_string(),
            data: format!("Subscribed to {}", url),
            event_name: None,
            timestamp: Utc::now().to_rfc3339(),
        },
    );

    let sid = session_id.clone();
    let task = tokio::spawn(async move {
        let mut buffer = String::new();
        while let Ok(Some(chunk)) = resp.chunk().await {
            buffer.push_str(&String::from_utf8_lossy(&chunk));
            while let Some(pos) = buffer.find("\n\n") {
                let frame = buffer[..pos].to_string();
                buffer = buffer[pos + 2..].to_string();

                let mut event_name: Option<String> = None;
                let mut data_lines = Vec::new();
                for line in frame.lines() {
                    if let Some(ev) = line.strip_prefix("event:") {
                        event_name = Some(ev.trim().to_string());
                    } else if let Some(d) = line.strip_prefix("data:") {
                        data_lines.push(d.trim_start().to_string());
                    }
                }
                if !data_lines.is_empty() {
                    emit_event(
                        &app,
                        RealtimeEventPayload {
                            session_id: sid.clone(),
                            protocol: "sse".to_string(),
                            kind: "message".to_string(),
                            data: data_lines.join("\n"),
                            event_name,
                            timestamp: Utc::now().to_rfc3339(),
                        },
                    );
                }
            }
        }
        emit_event(
            &app,
            RealtimeEventPayload {
                session_id: sid,
                protocol: "sse".to_string(),
                kind: "closed".to_string(),
                data: "SSE stream ended".to_string(),
                event_name: None,
                timestamp: Utc::now().to_rfc3339(),
            },
        );
    });

    if let Ok(mut guard) = manager.sse_sessions.lock() {
        guard.insert(session_id, task);
    }
    Ok(())
}

pub fn sse_disconnect(session_id: &str, manager: &RealtimeManager) {
    if let Ok(mut guard) = manager.sse_sessions.lock() {
        if let Some(task) = guard.remove(session_id) {
            task.abort();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_apply_ws_default_protocol() {
        assert_eq!(
            apply_ws_default_protocol("localhost:8080/ws", "http"),
            "ws://localhost:8080/ws"
        );
        assert_eq!(
            apply_ws_default_protocol("echo.websocket.org", "https"),
            "wss://echo.websocket.org"
        );
        assert_eq!(
            apply_ws_default_protocol("ws://localhost:8080/ws", "https"),
            "ws://localhost:8080/ws"
        );
        assert_eq!(
            apply_ws_default_protocol("wss://echo.websocket.org", "http"),
            "wss://echo.websocket.org"
        );
    }
}


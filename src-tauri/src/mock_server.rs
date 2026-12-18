use crate::models::{MockRoute, MockServerConfig};
use axum::body::Body;
use axum::extract::Request;
use axum::http::{HeaderName, HeaderValue, Response, StatusCode};
use axum::routing::any;
use axum::Router;
use chrono::Utc;
use serde::Serialize;
use std::collections::HashMap;
use std::str::FromStr;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::oneshot;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MockRequestLog {
    pub server_id: String,
    pub method: String,
    pub path: String,
    pub status: u16,
    pub matched: bool,
    pub timestamp: String,
}

struct RunningMock {
    port: u16,
    shutdown_tx: oneshot::Sender<()>,
}

#[derive(Default)]
pub struct MockServerManager {
    running: Mutex<HashMap<String, RunningMock>>,
}

/// Match a mock route path pattern (supports `:param` segments and `*` wildcard).
pub fn route_path_matches(pattern: &str, actual_path: &str) -> bool {
    let p_segs: Vec<&str> = pattern.trim_matches('/').split('/').collect();
    let a_segs: Vec<&str> = actual_path.trim_matches('/').split('/').collect();
    if p_segs.len() == 1 && p_segs[0] == "*" {
        return true;
    }
    if p_segs.len() != a_segs.len() {
        return false;
    }
    p_segs
        .iter()
        .zip(a_segs.iter())
        .all(|(p, a)| *p == "*" || p.starts_with(':') || p == a)
}

fn find_matching_route<'a>(routes: &'a [MockRoute], method: &str, path: &str) -> Option<&'a MockRoute> {
    routes.iter().find(|r| {
        r.enabled
            && (r.method.eq_ignore_ascii_case("ANY") || r.method.eq_ignore_ascii_case(method))
            && route_path_matches(&r.path, path)
    })
}

pub async fn start_mock_server(
    config: MockServerConfig,
    manager: &MockServerManager,
    app: AppHandle,
) -> Result<u16, String> {
    stop_mock_server(&config.id, manager);

    let addr = format!("127.0.0.1:{}", config.port);
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .map_err(|e| format!("Failed to bind {}: {}", addr, e))?;

    let bound_port = listener
        .local_addr()
        .map(|a| a.port())
        .unwrap_or(config.port);

    let routes = Arc::new(config.routes.clone());
    let server_id = config.id.clone();

    let router = Router::new().fallback(any(move |req: Request| {
        let routes = routes.clone();
        let app = app.clone();
        let server_id = server_id.clone();
        async move {
            let method = req.method().to_string();
            let path = req.uri().path().to_string();

            if let Some(matched) = find_matching_route(&routes, &method, &path) {
                if matched.delay_ms > 0 {
                    tokio::time::sleep(Duration::from_millis(matched.delay_ms.min(15_000))).await;
                }

                let status = StatusCode::from_u16(matched.status).unwrap_or(StatusCode::OK);
                let mut builder = Response::builder()
                    .status(status)
                    .header("Access-Control-Allow-Origin", "*");

                for h in &matched.headers {
                    if h.enabled && !h.key.trim().is_empty() {
                        if let (Ok(name), Ok(val)) = (
                            HeaderName::from_str(h.key.trim()),
                            HeaderValue::from_str(&h.value),
                        ) {
                            builder = builder.header(name, val);
                        }
                    }
                }

                let _ = app.emit(
                    "mock-request-log",
                    MockRequestLog {
                        server_id,
                        method,
                        path,
                        status: status.as_u16(),
                        matched: true,
                        timestamp: Utc::now().to_rfc3339(),
                    },
                );

                builder
                    .body(Body::from(matched.body.clone()))
                    .unwrap_or_else(|_| Response::new(Body::from(matched.body.clone())))
            } else {
                let _ = app.emit(
                    "mock-request-log",
                    MockRequestLog {
                        server_id,
                        method: method.clone(),
                        path: path.clone(),
                        status: 404,
                        matched: false,
                        timestamp: Utc::now().to_rfc3339(),
                    },
                );

                Response::builder()
                    .status(StatusCode::NOT_FOUND)
                    .header("Content-Type", "application/json")
                    .body(Body::from(format!(
                        r#"{{"error":"No mock route matched {} {}"}}"#,
                        method, path
                    )))
                    .unwrap()
            }
        }
    }));

    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
    tokio::spawn(async move {
        let _ = axum::serve(listener, router)
            .with_graceful_shutdown(async {
                let _ = shutdown_rx.await;
            })
            .await;
    });

    if let Ok(mut guard) = manager.running.lock() {
        guard.insert(
            config.id,
            RunningMock {
                port: bound_port,
                shutdown_tx,
            },
        );
    }

    Ok(bound_port)
}

pub fn stop_mock_server(server_id: &str, manager: &MockServerManager) {
    if let Ok(mut guard) = manager.running.lock() {
        if let Some(running) = guard.remove(server_id) {
            let _ = running.shutdown_tx.send(());
        }
    }
}

pub fn list_running_mocks(manager: &MockServerManager) -> HashMap<String, u16> {
    manager
        .running
        .lock()
        .map(|g| g.iter().map(|(k, v)| (k.clone(), v.port)).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_route_path_matching() {
        assert!(route_path_matches("/api/users/:id", "/api/users/42"));
        assert!(!route_path_matches("/api/users/:id", "/api/users/42/posts"));
        assert!(route_path_matches("/api/health", "/api/health"));
        assert!(route_path_matches("*", "/anything/at/all"));
    }
}

use crate::cookies::{build_cookie_header, parse_set_cookie};
use crate::models::{
    ApiRequest, AuthConfig, CookieItem, HttpResponseData, HttpResponseHeader,
};
use crate::variables::interpolate;
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::redirect::Policy;
use reqwest::{Client, Method};
use std::collections::HashMap;
use std::str::FromStr;
use std::time::{Duration, Instant};
use url::Url;

pub async fn execute_request(
    req: &ApiRequest,
    vars: &HashMap<String, String>,
    stored_cookies: &[CookieItem],
    global_ssl_verify: bool,
) -> Result<(HttpResponseData, Vec<CookieItem>), String> {
    let mut raw_url = interpolate(&req.url, vars).trim().to_string();
    if raw_url.is_empty() {
        return Err("Request URL is empty.".to_string());
    }
    if !raw_url.contains("://") {
        raw_url = format!("https://{}", raw_url);
    }

    let mut parsed_url = Url::parse(&raw_url).map_err(|e| format!("Invalid URL '{}': {}", raw_url, e))?;

    // Sync enabled query params only if not already represented, or rebuild cleanly when params are provided
    // Note: Frontend keeps URL and params table synced; we also apply API Key query auth here.
    if let AuthConfig::ApiKey { key, value, add_to } = &req.auth {
        if add_to == "query" && !key.trim().is_empty() {
            let k = interpolate(key, vars);
            let v = interpolate(value, vars);
            parsed_url.query_pairs_mut().append_pair(&k, &v);
        }
    }

    let verify_ssl = req.settings.verify_ssl && global_ssl_verify;
    let redirect_policy = if req.settings.follow_redirects {
        Policy::limited(req.settings.max_redirects)
    } else {
        Policy::none()
    };

    let mut client_builder = Client::builder()
        .redirect(redirect_policy)
        .danger_accept_invalid_certs(!verify_ssl);

    if req.settings.timeout_ms > 0 {
        client_builder = client_builder.timeout(Duration::from_millis(req.settings.timeout_ms));
    }

    let client = client_builder
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let method = Method::from_str(&req.method.to_uppercase())
        .map_err(|e| format!("Invalid HTTP method '{}': {}", req.method, e))?;

    let mut header_map = HeaderMap::new();
    let mut sent_headers: Vec<HttpResponseHeader> = Vec::new();

    // Default Postman-like headers
    header_map.insert(
        HeaderName::from_static("user-agent"),
        HeaderValue::from_static("PostbeanRuntime/0.1.0"),
    );
    header_map.insert(
        HeaderName::from_static("accept"),
        HeaderValue::from_static("*/*"),
    );

    // Attach cookies from cookie jar
    if let Some(cookie_str) = build_cookie_header(stored_cookies, &parsed_url) {
        if let Ok(val) = HeaderValue::from_str(&cookie_str) {
            header_map.insert(HeaderName::from_static("cookie"), val);
        }
    }

    // Apply user-defined headers
    for h in &req.headers {
        if !h.enabled || h.key.trim().is_empty() {
            continue;
        }
        let k = interpolate(&h.key, vars);
        let v = interpolate(&h.value, vars);
        if let (Ok(name), Ok(val)) = (HeaderName::from_str(k.trim()), HeaderValue::from_str(&v)) {
            header_map.insert(name, val);
        }
    }

    // Apply Auth headers
    match &req.auth {
        AuthConfig::Bearer { token } if !token.trim().is_empty() => {
            let t = interpolate(token, vars);
            if let Ok(val) = HeaderValue::from_str(&format!("Bearer {}", t)) {
                header_map.insert(HeaderName::from_static("authorization"), val);
            }
        }
        AuthConfig::Basic { username, password } => {
            let creds = format!(
                "{}:{}",
                interpolate(username, vars),
                interpolate(password, vars)
            );
            let encoded = format!("Basic {}", STANDARD.encode(creds));
            if let Ok(val) = HeaderValue::from_str(&encoded) {
                header_map.insert(HeaderName::from_static("authorization"), val);
            }
        }
        AuthConfig::ApiKey { key, value, add_to } if add_to == "header" && !key.trim().is_empty() => {
            let k = interpolate(key, vars);
            let v = interpolate(value, vars);
            if let (Ok(name), Ok(val)) = (HeaderName::from_str(k.trim()), HeaderValue::from_str(&v)) {
                header_map.insert(name, val);
            }
        }
        _ => {}
    }

    let mut request_builder = client.request(method, parsed_url.clone());

    // Apply body
    match req.body.mode.as_str() {
        "raw" => {
            let raw_body = interpolate(&req.body.raw, vars);
            if !header_map.contains_key("content-type") {
                let ct = match req.body.raw_language.as_str() {
                    "json" => "application/json",
                    "javascript" => "application/javascript",
                    "html" => "text/html",
                    "xml" => "application/xml",
                    _ => "text/plain",
                };
                header_map.insert(
                    HeaderName::from_static("content-type"),
                    HeaderValue::from_static(ct),
                );
            }
            request_builder = request_builder.body(raw_body);
        }
        "urlencoded" => {
            let pairs: Vec<(String, String)> = req
                .body
                .urlencoded
                .iter()
                .filter(|kv| kv.enabled && !kv.key.trim().is_empty())
                .map(|kv| (interpolate(&kv.key, vars), interpolate(&kv.value, vars)))
                .collect();
            request_builder = request_builder.form(&pairs);
        }
        "form-data" => {
            let mut form = reqwest::multipart::Form::new();
            for kv in req.body.form_data.iter().filter(|kv| kv.enabled && !kv.key.trim().is_empty()) {
                let k = interpolate(&kv.key, vars);
                let v = interpolate(&kv.value, vars);
                if kv.field_type == "file" && !v.is_empty() {
                    let bytes = tokio::fs::read(&v)
                        .await
                        .map_err(|e| format!("Failed to read form-data file '{}': {}", v, e))?;
                    let file_name = std::path::Path::new(&v)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("file")
                        .to_string();
                    let part = reqwest::multipart::Part::bytes(bytes).file_name(file_name);
                    form = form.part(k, part);
                } else {
                    form = form.text(k, v);
                }
            }
            request_builder = request_builder.multipart(form);
        }
        "binary" => {
            let path = interpolate(&req.body.binary_path, vars);
            if !path.is_empty() {
                let bytes = tokio::fs::read(&path)
                    .await
                    .map_err(|e| format!("Failed to read binary file '{}': {}", path, e))?;
                if !header_map.contains_key("content-type") {
                    header_map.insert(
                        HeaderName::from_static("content-type"),
                        HeaderValue::from_static("application/octet-stream"),
                    );
                }
                request_builder = request_builder.body(bytes);
            }
        }
        "graphql" => {
            let q = interpolate(&req.body.graphql.query, vars);
            let v_str = interpolate(&req.body.graphql.variables, vars);
            let v_json: serde_json::Value =
                serde_json::from_str(&v_str).unwrap_or(serde_json::json!({}));
            let payload = serde_json::json!({
                "query": q,
                "variables": v_json
            })
            .to_string();
            if !header_map.contains_key("content-type") {
                header_map.insert(
                    HeaderName::from_static("content-type"),
                    HeaderValue::from_static("application/json"),
                );
            }
            request_builder = request_builder.body(payload);
        }
        _ => {}
    }

    for (k, v) in header_map.iter() {
        sent_headers.push(HttpResponseHeader {
            key: k.to_string(),
            value: v.to_str().unwrap_or("<binary>").to_string(),
        });
    }

    let resolved_url = parsed_url.to_string();
    let start = Instant::now();
    let resp = request_builder
        .headers(header_map)
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    let status = resp.status().as_u16();
    let status_text = resp
        .status()
        .canonical_reason()
        .unwrap_or("")
        .to_string();

    let mut resp_headers = Vec::new();
    let mut header_size_bytes: usize = 0;
    let mut captured_cookies: Vec<CookieItem> = Vec::new();
    let mut content_type = String::new();

    for (name, value) in resp.headers().iter() {
        let k = name.to_string();
        let v = value.to_str().unwrap_or("").to_string();
        header_size_bytes += k.len() + v.len() + 4;
        if k.eq_ignore_ascii_case("content-type") {
            content_type = v.clone();
        }
        if k.eq_ignore_ascii_case("set-cookie") {
            if let Some(c) = parse_set_cookie(&v, &parsed_url) {
                captured_cookies.push(c);
            }
        }
        resp_headers.push(HttpResponseHeader { key: k, value: v });
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read response body: {}", e))?;
    let duration_ms = start.elapsed().as_millis() as u64;
    let size_bytes = bytes.len();

    let lower_ct = content_type.to_lowercase();
    let is_binary = lower_ct.starts_with("image/")
        || lower_ct.starts_with("audio/")
        || lower_ct.starts_with("video/")
        || lower_ct.contains("octet-stream")
        || lower_ct.contains("pdf");

    let body = if is_binary {
        STANDARD.encode(&bytes)
    } else {
        String::from_utf8_lossy(&bytes).to_string()
    };

    let data = HttpResponseData {
        status,
        status_text,
        duration_ms,
        size_bytes,
        header_size_bytes,
        headers: resp_headers,
        cookies: captured_cookies.clone(),
        body,
        is_binary,
        content_type,
        resolved_url,
        request_headers_sent: sent_headers,
        test_results: Vec::new(),
        script_logs: Vec::new(),
        script_error: None,
    };

    Ok((data, captured_cookies))
}

use crate::models::{
    ApiRequest, AuthConfig, BodyConfig, Collection, CollectionItem, EnvVariable, Environment,
    GraphqlBody, ImportResult, KeyValue, RequestSettings,
};
use serde_json::{json, Value};
use uuid::Uuid;

/// Auto-detect and import cURL command, Postman Collection v2.1 JSON, or Postman Environment JSON.
pub fn import_from_text(raw: &str) -> Result<ImportResult, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Import input is empty.".to_string());
    }

    if trimmed.starts_with("curl ") || trimmed.starts_with("curl\n") || trimmed == "curl" {
        let req = parse_curl(trimmed)?;
        return Ok(ImportResult {
            kind: "request".to_string(),
            collection: None,
            environment: None,
            request: Some(req),
        });
    }

    let json_val: Value =
        serde_json::from_str(trimmed).map_err(|e| format!("Invalid JSON or cURL command: {}", e))?;

    // Detect Postman Collection v2.x
    if json_val.get("info").is_some() && json_val.get("item").is_some() {
        let col = parse_postman_collection(&json_val)?;
        return Ok(ImportResult {
            kind: "collection".to_string(),
            collection: Some(col),
            environment: None,
            request: None,
        });
    }

    // Detect Postman Environment JSON
    if json_val.get("values").is_some() && json_val.get("name").is_some() {
        let env = parse_postman_environment(&json_val)?;
        return Ok(ImportResult {
            kind: "environment".to_string(),
            collection: None,
            environment: Some(env),
            request: None,
        });
    }

    Err("Unrecognized format. Supported: Postman Collection v2.1 JSON, Postman Environment JSON, or cURL command.".to_string())
}

fn parse_postman_environment(val: &Value) -> Result<Environment, String> {
    let name = val
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Imported Environment")
        .to_string();

    let mut variables = Vec::new();
    if let Some(arr) = val.get("values").and_then(|v| v.as_array()) {
        for item in arr {
            let key = item
                .get("key")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let value = item
                .get("value")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let enabled = item
                .get("enabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let var_type = item
                .get("type")
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();

            variables.push(EnvVariable {
                id: Uuid::new_v4().to_string(),
                key,
                initial_value: value.clone(),
                current_value: value,
                var_type,
                enabled,
            });
        }
    }

    Ok(Environment {
        id: Uuid::new_v4().to_string(),
        name,
        variables,
    })
}

fn parse_postman_collection(val: &Value) -> Result<Collection, String> {
    let info = val.get("info").ok_or("Missing 'info' in Postman Collection")?;
    let name = info
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Imported Collection")
        .to_string();
    let description = info
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let items = val
        .get("item")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(parse_postman_item).collect())
        .unwrap_or_default();

    let variables = val
        .get("variable")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|v| {
                    let value = v
                        .get("value")
                        .and_then(|x| x.as_str())
                        .unwrap_or("")
                        .to_string();
                    EnvVariable {
                        id: Uuid::new_v4().to_string(),
                        key: v
                            .get("key")
                            .and_then(|x| x.as_str())
                            .unwrap_or("")
                            .to_string(),
                        initial_value: value.clone(),
                        current_value: value,
                        var_type: "default".to_string(),
                        enabled: !v.get("disabled").and_then(|x| x.as_bool()).unwrap_or(false),
                    }
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(Collection {
        id: Uuid::new_v4().to_string(),
        name,
        description,
        items,
        variables,
    })
}

fn parse_postman_item(item: &Value) -> Option<CollectionItem> {
    let name = item
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled")
        .to_string();

    if let Some(sub_items) = item.get("item").and_then(|v| v.as_array()) {
        return Some(CollectionItem::Folder {
            id: Uuid::new_v4().to_string(),
            name,
            description: item
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            items: sub_items.iter().filter_map(parse_postman_item).collect(),
        });
    }

    let req_val = item.get("request")?;
    let method = req_val
        .get("method")
        .and_then(|v| v.as_str())
        .unwrap_or("GET")
        .to_uppercase();

    let (url, params) = match req_val.get("url") {
        Some(Value::String(s)) => (s.clone(), Vec::new()),
        Some(Value::Object(obj)) => {
            let raw = obj
                .get("raw")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let q_params = obj
                .get("query")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|q| KeyValue {
                            id: Uuid::new_v4().to_string(),
                            key: q.get("key").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                            value: q.get("value").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                            description: q
                                .get("description")
                                .and_then(|x| x.as_str())
                                .unwrap_or("")
                                .to_string(),
                            enabled: !q.get("disabled").and_then(|x| x.as_bool()).unwrap_or(false),
                            field_type: "text".to_string(),
                        })
                        .collect()
                })
                .unwrap_or_default();
            (raw, q_params)
        }
        _ => (String::new(), Vec::new()),
    };

    let headers = req_val
        .get("header")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|h| KeyValue {
                    id: Uuid::new_v4().to_string(),
                    key: h.get("key").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                    value: h.get("value").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                    description: h
                        .get("description")
                        .and_then(|x| x.as_str())
                        .unwrap_or("")
                        .to_string(),
                    enabled: !h.get("disabled").and_then(|x| x.as_bool()).unwrap_or(false),
                    field_type: "text".to_string(),
                })
                .collect()
        })
        .unwrap_or_default();

    let auth = parse_postman_auth(req_val.get("auth"));
    let body = parse_postman_body(req_val.get("body"));

    let mut pre_script = String::new();
    let mut post_script = String::new();
    if let Some(events) = item.get("event").and_then(|v| v.as_array()) {
        for ev in events {
            let listen = ev.get("listen").and_then(|v| v.as_str()).unwrap_or("");
            let lines = ev
                .get("script")
                .and_then(|s| s.get("exec"))
                .and_then(|e| e.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|l| l.as_str())
                        .collect::<Vec<_>>()
                        .join("\n")
                })
                .unwrap_or_default();
            if listen == "prerequest" {
                pre_script = lines;
            } else if listen == "test" {
                post_script = lines;
            }
        }
    }

    let id = Uuid::new_v4().to_string();
    Some(CollectionItem::Request {
        id: id.clone(),
        request: ApiRequest {
            id,
            name,
            method,
            url,
            params,
            headers,
            auth,
            body,
            pre_request_script: pre_script,
            post_response_script: post_script,
            settings: RequestSettings::default(),
            description: req_val
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
        },
    })
}

fn find_auth_kv(arr: &[Value], key_name: &str) -> String {
    arr.iter()
        .find(|v| v.get("key").and_then(|k| k.as_str()) == Some(key_name))
        .and_then(|v| v.get("value").and_then(|x| x.as_str()))
        .unwrap_or("")
        .to_string()
}

fn parse_postman_auth(val: Option<&Value>) -> AuthConfig {
    let Some(auth) = val else {
        return AuthConfig::None;
    };
    let auth_type = auth.get("type").and_then(|v| v.as_str()).unwrap_or("noauth");
    match auth_type {
        "bearer" => {
            let token = auth
                .get("bearer")
                .and_then(|v| v.as_array())
                .map(|arr| find_auth_kv(arr, "token"))
                .unwrap_or_default();
            AuthConfig::Bearer { token }
        }
        "basic" => {
            let arr = auth.get("basic").and_then(|v| v.as_array());
            AuthConfig::Basic {
                username: arr.map(|a| find_auth_kv(a, "username")).unwrap_or_default(),
                password: arr.map(|a| find_auth_kv(a, "password")).unwrap_or_default(),
            }
        }
        "apikey" => {
            let arr = auth.get("apikey").and_then(|v| v.as_array());
            AuthConfig::ApiKey {
                key: arr.map(|a| find_auth_kv(a, "key")).unwrap_or_default(),
                value: arr.map(|a| find_auth_kv(a, "value")).unwrap_or_default(),
                add_to: arr
                    .map(|a| {
                        let loc = find_auth_kv(a, "in");
                        if loc.is_empty() { "header".to_string() } else { loc }
                    })
                    .unwrap_or_else(|| "header".to_string()),
            }
        }
        _ => AuthConfig::None,
    }
}

fn parse_postman_body(val: Option<&Value>) -> BodyConfig {
    let Some(b) = val else {
        return BodyConfig::default();
    };
    let mode = b.get("mode").and_then(|v| v.as_str()).unwrap_or("none");
    let mut cfg = BodyConfig::default();
    match mode {
        "raw" => {
            cfg.mode = "raw".to_string();
            cfg.raw = b.get("raw").and_then(|v| v.as_str()).unwrap_or("").to_string();
            cfg.raw_language = b
                .get("options")
                .and_then(|o| o.get("raw"))
                .and_then(|r| r.get("language"))
                .and_then(|l| l.as_str())
                .unwrap_or("json")
                .to_string();
        }
        "urlencoded" => {
            cfg.mode = "urlencoded".to_string();
            cfg.urlencoded = b
                .get("urlencoded")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|kv| KeyValue {
                            id: Uuid::new_v4().to_string(),
                            key: kv.get("key").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                            value: kv.get("value").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                            description: kv.get("description").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                            enabled: !kv.get("disabled").and_then(|x| x.as_bool()).unwrap_or(false),
                            field_type: "text".to_string(),
                        })
                        .collect()
                })
                .unwrap_or_default();
        }
        "formdata" => {
            cfg.mode = "form-data".to_string();
            cfg.form_data = b
                .get("formdata")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|kv| {
                            let ft = kv.get("type").and_then(|x| x.as_str()).unwrap_or("text");
                            let val = if ft == "file" {
                                kv.get("src").and_then(|x| x.as_str()).unwrap_or("")
                            } else {
                                kv.get("value").and_then(|x| x.as_str()).unwrap_or("")
                            };
                            KeyValue {
                                id: Uuid::new_v4().to_string(),
                                key: kv.get("key").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                                value: val.to_string(),
                                description: kv.get("description").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                                enabled: !kv.get("disabled").and_then(|x| x.as_bool()).unwrap_or(false),
                                field_type: ft.to_string(),
                            }
                        })
                        .collect()
                })
                .unwrap_or_default();
        }
        "graphql" => {
            cfg.mode = "graphql".to_string();
            if let Some(g) = b.get("graphql") {
                cfg.graphql = GraphqlBody {
                    query: g.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    variables: g
                        .get("variables")
                        .and_then(|v| v.as_str())
                        .unwrap_or("{}")
                        .to_string(),
                };
            }
        }
        _ => {}
    }
    cfg
}

/// Export a Postbean Collection into valid Postman Collection v2.1 JSON.
pub fn export_postman_collection(col: &Collection) -> Result<String, String> {
    let val = json!({
        "info": {
            "_postman_id": col.id,
            "name": col.name,
            "description": col.description,
            "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
        },
        "item": col.items.iter().map(export_item).collect::<Vec<_>>(),
        "variable": col.variables.iter().map(|v| json!({
            "key": v.key,
            "value": v.current_value,
            "disabled": !v.enabled
        })).collect::<Vec<_>>()
    });

    serde_json::to_string_pretty(&val).map_err(|e| format!("Failed to serialize collection: {}", e))
}

fn export_item(item: &CollectionItem) -> Value {
    match item {
        CollectionItem::Folder {
            name,
            description,
            items,
            ..
        } => json!({
            "name": name,
            "description": description,
            "item": items.iter().map(export_item).collect::<Vec<_>>()
        }),
        CollectionItem::Request { request, .. } => {
            let mut req_obj = json!({
                "method": request.method,
                "header": request.headers.iter().map(|h| json!({
                    "key": h.key,
                    "value": h.value,
                    "description": h.description,
                    "disabled": !h.enabled
                })).collect::<Vec<_>>(),
                "url": {
                    "raw": request.url,
                    "query": request.params.iter().map(|p| json!({
                        "key": p.key,
                        "value": p.value,
                        "description": p.description,
                        "disabled": !p.enabled
                    })).collect::<Vec<_>>()
                }
            });

            if request.body.mode != "none" {
                let body_val = match request.body.mode.as_str() {
                    "raw" => json!({
                        "mode": "raw",
                        "raw": request.body.raw,
                        "options": { "raw": { "language": request.body.raw_language } }
                    }),
                    "urlencoded" => json!({
                        "mode": "urlencoded",
                        "urlencoded": request.body.urlencoded.iter().map(|kv| json!({
                            "key": kv.key,
                            "value": kv.value,
                            "disabled": !kv.enabled
                        })).collect::<Vec<_>>()
                    }),
                    "form-data" => json!({
                        "mode": "formdata",
                        "formdata": request.body.form_data.iter().map(|kv| json!({
                            "key": kv.key,
                            "value": kv.value,
                            "type": kv.field_type,
                            "disabled": !kv.enabled
                        })).collect::<Vec<_>>()
                    }),
                    "graphql" => json!({
                        "mode": "graphql",
                        "graphql": {
                            "query": request.body.graphql.query,
                            "variables": request.body.graphql.variables
                        }
                    }),
                    _ => json!({}),
                };
                req_obj["body"] = body_val;
            }

            json!({
                "name": request.name,
                "request": req_obj
            })
        }
    }
}

/// Parse a cURL command into a Postbean `ApiRequest`.
pub fn parse_curl(cmd: &str) -> Result<ApiRequest, String> {
    let cleaned = cmd.replace("\\\r\n", " ").replace("\\\n", " ");
    let tokens = shell_words::split(&cleaned).map_err(|e| format!("Failed to parse cURL: {}", e))?;
    if tokens.is_empty() || tokens[0] != "curl" {
        return Err("Command must start with 'curl'".to_string());
    }

    let mut method: Option<String> = None;
    let mut url = String::new();
    let mut headers: Vec<KeyValue> = Vec::new();
    let mut auth = AuthConfig::None;
    let mut body = BodyConfig::default();

    let mut i = 1;
    while i < tokens.len() {
        let tok = &tokens[i];
        match tok.as_str() {
            "-X" | "--request" => {
                if let Some(m) = tokens.get(i + 1) {
                    method = Some(m.to_uppercase());
                    i += 2;
                    continue;
                }
            }
            "-H" | "--header" => {
                if let Some(h) = tokens.get(i + 1) {
                    if let Some((k, v)) = h.split_once(':') {
                        headers.push(KeyValue {
                            id: Uuid::new_v4().to_string(),
                            key: k.trim().to_string(),
                            value: v.trim().to_string(),
                            description: String::new(),
                            enabled: true,
                            field_type: "text".to_string(),
                        });
                    }
                    i += 2;
                    continue;
                }
            }
            "-d" | "--data" | "--data-raw" | "--data-binary" => {
                if let Some(d) = tokens.get(i + 1) {
                    body.mode = "raw".to_string();
                    body.raw = d.clone();
                    body.raw_language = if d.trim_start().starts_with('{') || d.trim_start().starts_with('[') {
                        "json".to_string()
                    } else {
                        "text".to_string()
                    };
                    if method.is_none() {
                        method = Some("POST".to_string());
                    }
                    i += 2;
                    continue;
                }
            }
            "--data-urlencode" => {
                if let Some(d) = tokens.get(i + 1) {
                    body.mode = "urlencoded".to_string();
                    let (k, v) = d.split_once('=').unwrap_or((d, ""));
                    body.urlencoded.push(KeyValue {
                        id: Uuid::new_v4().to_string(),
                        key: k.to_string(),
                        value: v.to_string(),
                        description: String::new(),
                        enabled: true,
                        field_type: "text".to_string(),
                    });
                    if method.is_none() {
                        method = Some("POST".to_string());
                    }
                    i += 2;
                    continue;
                }
            }
            "-u" | "--user" => {
                if let Some(u) = tokens.get(i + 1) {
                    let (user, pass) = u.split_once(':').unwrap_or((u, ""));
                    auth = AuthConfig::Basic {
                        username: user.to_string(),
                        password: pass.to_string(),
                    };
                    i += 2;
                    continue;
                }
            }
            "--url" => {
                if let Some(u) = tokens.get(i + 1) {
                    url = u.clone();
                    i += 2;
                    continue;
                }
            }
            "-L" | "--location" | "-s" | "--silent" | "-i" | "--include" | "-k" | "--insecure" => {
                i += 1;
                continue;
            }
            other => {
                if !other.starts_with('-') && url.is_empty() {
                    url = other.to_string();
                }
            }
        }
        i += 1;
    }

    if url.is_empty() {
        return Err("No URL found in cURL command.".to_string());
    }

    let id = Uuid::new_v4().to_string();
    Ok(ApiRequest {
        id,
        name: url.clone(),
        method: method.unwrap_or_else(|| "GET".to_string()),
        url,
        params: Vec::new(),
        headers,
        auth,
        body,
        pre_request_script: String::new(),
        post_response_script: String::new(),
        settings: RequestSettings::default(),
        description: "Imported from cURL".to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_curl_post_json() {
        let cmd = r#"curl -X POST 'https://api.example.com/items' -H 'Content-Type: application/json' -H 'X-API-Key: secret' -d '{"name":"bean"}'"#;
        let req = parse_curl(cmd).unwrap();
        assert_eq!(req.method, "POST");
        assert_eq!(req.url, "https://api.example.com/items");
        assert_eq!(req.headers.len(), 2);
        assert_eq!(req.body.mode, "raw");
        assert_eq!(req.body.raw_language, "json");
        assert_eq!(req.body.raw, r#"{"name":"bean"}"#);
    }

    #[test]
    fn test_postman_collection_roundtrip() {
        let sample = r#"{
            "info": { "name": "Demo API", "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
            "item": [
                {
                    "name": "Get Users",
                    "request": {
                        "method": "GET",
                        "header": [{"key": "Accept", "value": "application/json"}],
                        "url": {"raw": "https://jsonplaceholder.typicode.com/users"}
                    }
                }
            ]
        }"#;
        let res = import_from_text(sample).unwrap();
        assert_eq!(res.kind, "collection");
        let col = res.collection.unwrap();
        assert_eq!(col.name, "Demo API");
        assert_eq!(col.items.len(), 1);
        let exported = export_postman_collection(&col).unwrap();
        assert!(exported.contains("Demo API"));
        assert!(exported.contains("Get Users"));
    }
}

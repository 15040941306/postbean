use crate::models::{
    ApiRequest, AppSettings, AuthConfig, BodyConfig, Collection, CollectionItem, EnvVariable,
    Environment, KeyValue, MockRoute, MockServerConfig, RequestSettings, WorkspaceData,
};
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

pub fn workspace_file_path() -> PathBuf {
    let mut dir = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    dir.push("postbean");
    let _ = fs::create_dir_all(&dir);
    dir.push("workspace.json");
    dir
}

pub fn load_workspace() -> WorkspaceData {
    let path = workspace_file_path();
    if let Ok(content) = fs::read_to_string(&path) {
        if let Ok(data) = serde_json::from_str::<WorkspaceData>(&content) {
            return data;
        }
    }
    let default_data = create_default_workspace();
    let _ = save_workspace(&default_data);
    default_data
}

pub fn save_workspace(data: &WorkspaceData) -> Result<(), String> {
    let path = workspace_file_path();
    let tmp_path = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(data)
        .map_err(|e| format!("Failed to serialize workspace: {}", e))?;
    fs::write(&tmp_path, json).map_err(|e| format!("Failed to write temp workspace: {}", e))?;
    fs::rename(&tmp_path, &path).map_err(|e| format!("Failed to commit workspace file: {}", e))?;
    Ok(())
}

fn create_default_workspace() -> WorkspaceData {
    let env_id = Uuid::new_v4().to_string();
    let req1_id = Uuid::new_v4().to_string();
    let req2_id = Uuid::new_v4().to_string();
    let req3_id = Uuid::new_v4().to_string();

    let starter_collection = Collection {
        id: Uuid::new_v4().to_string(),
        name: "Postbean Starter API".to_string(),
        description: "Sample offline collection demonstrating GET, POST JSON, and variable interpolation.".to_string(),
        variables: vec![],
        items: vec![
            CollectionItem::Request {
                id: req1_id.clone(),
                request: ApiRequest {
                    id: req1_id,
                    name: "Get Post by ID".to_string(),
                    method: "GET".to_string(),
                    url: "{{baseUrl}}/posts/1".to_string(),
                    params: vec![],
                    headers: vec![KeyValue {
                        id: Uuid::new_v4().to_string(),
                        key: "Accept".to_string(),
                        value: "application/json".to_string(),
                        description: "Expect JSON response".to_string(),
                        enabled: true,
                        field_type: "text".to_string(),
                    }],
                    auth: AuthConfig::None,
                    body: BodyConfig::default(),
                    pre_request_script: String::new(),
                    post_response_script: String::new(),
                    settings: RequestSettings::default(),
                    description: "Fetch a sample post".to_string(),
                },
            },
            CollectionItem::Folder {
                id: Uuid::new_v4().to_string(),
                name: "Users".to_string(),
                description: "User CRUD examples".to_string(),
                items: vec![
                    CollectionItem::Request {
                        id: req2_id.clone(),
                        request: ApiRequest {
                            id: req2_id,
                            name: "Create Post (JSON)".to_string(),
                            method: "POST".to_string(),
                            url: "{{baseUrl}}/posts".to_string(),
                            params: vec![],
                            headers: vec![KeyValue {
                                id: Uuid::new_v4().to_string(),
                                key: "Content-Type".to_string(),
                                value: "application/json".to_string(),
                                description: String::new(),
                                enabled: true,
                                field_type: "text".to_string(),
                            }],
                            auth: AuthConfig::None,
                            body: BodyConfig {
                                mode: "raw".to_string(),
                                raw: "{\n  \"title\": \"Hello Postbean\",\n  \"body\": \"Powered by Rust & Tauri\",\n  \"userId\": 1\n}".to_string(),
                                raw_language: "json".to_string(),
                                ..BodyConfig::default()
                            },
                            pre_request_script: String::new(),
                            post_response_script: String::new(),
                            settings: RequestSettings::default(),
                            description: "Create a new post".to_string(),
                        },
                    },
                    CollectionItem::Request {
                        id: req3_id.clone(),
                        request: ApiRequest {
                            id: req3_id,
                            name: "Echo Headers & Query".to_string(),
                            method: "GET".to_string(),
                            url: "https://httpbin.org/anything?source=postbean&ts={{$timestamp}}".to_string(),
                            params: vec![
                                KeyValue {
                                    id: Uuid::new_v4().to_string(),
                                    key: "source".to_string(),
                                    value: "postbean".to_string(),
                                    description: String::new(),
                                    enabled: true,
                                    field_type: "text".to_string(),
                                },
                                KeyValue {
                                    id: Uuid::new_v4().to_string(),
                                    key: "ts".to_string(),
                                    value: "{{$timestamp}}".to_string(),
                                    description: "Dynamic timestamp".to_string(),
                                    enabled: true,
                                    field_type: "text".to_string(),
                                },
                            ],
                            headers: vec![],
                            auth: AuthConfig::None,
                            body: BodyConfig::default(),
                            pre_request_script: String::new(),
                            post_response_script: String::new(),
                            settings: RequestSettings::default(),
                            description: "Inspect request echo via httpbin".to_string(),
                        },
                    },
                ],
            },
        ],
    };

    let starter_env = Environment {
        id: env_id.clone(),
        name: "Local / Demo".to_string(),
        variables: vec![EnvVariable {
            id: Uuid::new_v4().to_string(),
            key: "baseUrl".to_string(),
            initial_value: "https://jsonplaceholder.typicode.com".to_string(),
            current_value: "https://jsonplaceholder.typicode.com".to_string(),
            var_type: "default".to_string(),
            enabled: true,
        }],
    };

    WorkspaceData {
        collections: vec![starter_collection],
        environments: vec![starter_env],
        globals: vec![EnvVariable {
            id: Uuid::new_v4().to_string(),
            key: "appName".to_string(),
            initial_value: "Postbean".to_string(),
            current_value: "Postbean".to_string(),
            var_type: "default".to_string(),
            enabled: true,
        }],
        active_environment_id: Some(env_id),
        history: vec![],
        cookies: vec![],
        mock_servers: vec![MockServerConfig {
            id: Uuid::new_v4().to_string(),
            name: "Local Demo Mock".to_string(),
            port: 3456,
            routes: vec![
                MockRoute {
                    id: Uuid::new_v4().to_string(),
                    method: "GET".to_string(),
                    path: "/api/health".to_string(),
                    status: 200,
                    delay_ms: 0,
                    headers: vec![KeyValue {
                        id: Uuid::new_v4().to_string(),
                        key: "Content-Type".to_string(),
                        value: "application/json".to_string(),
                        description: String::new(),
                        enabled: true,
                        field_type: "text".to_string(),
                    }],
                    body: "{\n  \"status\": \"ok\",\n  \"engine\": \"postbean-mock\"\n}".to_string(),
                    enabled: true,
                },
                MockRoute {
                    id: Uuid::new_v4().to_string(),
                    method: "GET".to_string(),
                    path: "/api/users/:id".to_string(),
                    status: 200,
                    delay_ms: 50,
                    headers: vec![KeyValue {
                        id: Uuid::new_v4().to_string(),
                        key: "Content-Type".to_string(),
                        value: "application/json".to_string(),
                        description: String::new(),
                        enabled: true,
                        field_type: "text".to_string(),
                    }],
                    body: "{\n  \"id\": 1,\n  \"name\": \"Ada Lovelace\",\n  \"role\": \"engineer\"\n}".to_string(),
                    enabled: true,
                },
            ],
        }],
        settings: AppSettings::default(),
    }
}

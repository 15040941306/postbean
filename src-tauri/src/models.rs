use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KeyValue {
    pub id: String,
    pub key: String,
    pub value: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    /// For form-data: "text" or "file"
    #[serde(default = "default_kv_type")]
    pub field_type: String,
}

fn default_true() -> bool {
    true
}

fn default_kv_type() -> String {
    "text".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum AuthConfig {
    None,
    Inherit,
    Bearer {
        token: String,
    },
    Basic {
        username: String,
        password: String,
    },
    ApiKey {
        key: String,
        value: String,
        /// "header" or "query"
        add_to: String,
    },
}

impl Default for AuthConfig {
    fn default() -> Self {
        AuthConfig::None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GraphqlBody {
    pub query: String,
    pub variables: String,
}

impl Default for GraphqlBody {
    fn default() -> Self {
        Self {
            query: String::new(),
            variables: "{}".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BodyConfig {
    /// "none" | "form-data" | "urlencoded" | "raw" | "binary" | "graphql"
    pub mode: String,
    #[serde(default)]
    pub raw: String,
    /// "json" | "text" | "javascript" | "html" | "xml"
    #[serde(default = "default_raw_lang")]
    pub raw_language: String,
    #[serde(default)]
    pub form_data: Vec<KeyValue>,
    #[serde(default)]
    pub urlencoded: Vec<KeyValue>,
    #[serde(default)]
    pub binary_path: String,
    #[serde(default)]
    pub graphql: GraphqlBody,
}

fn default_raw_lang() -> String {
    "json".to_string()
}

impl Default for BodyConfig {
    fn default() -> Self {
        Self {
            mode: "none".to_string(),
            raw: String::new(),
            raw_language: "json".to_string(),
            form_data: Vec::new(),
            urlencoded: Vec::new(),
            binary_path: String::new(),
            graphql: GraphqlBody::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RequestSettings {
    #[serde(default = "default_true")]
    pub follow_redirects: bool,
    #[serde(default = "default_max_redirects")]
    pub max_redirects: usize,
    #[serde(default = "default_true")]
    pub verify_ssl: bool,
    #[serde(default = "default_timeout_ms")]
    pub timeout_ms: u64,
    #[serde(default = "default_true")]
    pub encode_url: bool,
}

fn default_max_redirects() -> usize {
    10
}

fn default_timeout_ms() -> u64 {
    30_000
}

impl Default for RequestSettings {
    fn default() -> Self {
        Self {
            follow_redirects: true,
            max_redirects: 10,
            verify_ssl: true,
            timeout_ms: 30_000,
            encode_url: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApiRequest {
    pub id: String,
    pub name: String,
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub params: Vec<KeyValue>,
    #[serde(default)]
    pub headers: Vec<KeyValue>,
    #[serde(default)]
    pub auth: AuthConfig,
    #[serde(default)]
    pub body: BodyConfig,
    #[serde(default)]
    pub pre_request_script: String,
    #[serde(default)]
    pub post_response_script: String,
    #[serde(default)]
    pub settings: RequestSettings,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "itemType", rename_all = "camelCase")]
pub enum CollectionItem {
    Folder {
        id: String,
        name: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        items: Vec<CollectionItem>,
    },
    Request {
        id: String,
        request: ApiRequest,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub items: Vec<CollectionItem>,
    #[serde(default)]
    pub variables: Vec<EnvVariable>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EnvVariable {
    pub id: String,
    pub key: String,
    #[serde(default)]
    pub initial_value: String,
    #[serde(default)]
    pub current_value: String,
    /// "default" | "secret"
    #[serde(default = "default_var_type")]
    pub var_type: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_var_type() -> String {
    "default".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub variables: Vec<EnvVariable>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CookieItem {
    pub id: String,
    pub domain: String,
    pub path: String,
    pub name: String,
    pub value: String,
    #[serde(default)]
    pub expires: Option<String>,
    #[serde(default)]
    pub http_only: bool,
    #[serde(default)]
    pub secure: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub timestamp: String,
    pub request: ApiRequest,
    pub status: Option<u16>,
    pub status_text: Option<String>,
    pub duration_ms: Option<u64>,
    pub size_bytes: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// "dark" | "light"
    #[serde(default = "default_theme")]
    pub theme: String,
    /// Hex accent color, e.g. "#ff6c37"
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    /// "horizontal" | "vertical"
    #[serde(default = "default_layout")]
    pub layout: String,
    /// "https" | "http"
    #[serde(default = "default_protocol")]
    pub default_protocol: String,
    #[serde(default = "default_true")]
    pub ssl_verification: bool,
    #[serde(default = "default_timeout_ms")]
    pub request_timeout_ms: u64,
    #[serde(default = "default_font_size")]
    pub editor_font_size: u8,
}

fn default_theme() -> String {
    "dark".to_string()
}

fn default_accent_color() -> String {
    "#ff6c37".to_string()
}

fn default_layout() -> String {
    "vertical".to_string()
}

fn default_protocol() -> String {
    "https".to_string()
}

fn default_font_size() -> u8 {
    13
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            accent_color: "#ff6c37".to_string(),
            layout: "vertical".to_string(),
            default_protocol: default_protocol(),
            ssl_verification: true,
            request_timeout_ms: 30_000,
            editor_font_size: 13,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MockRoute {
    pub id: String,
    pub method: String,
    pub path: String,
    pub status: u16,
    #[serde(default)]
    pub delay_ms: u64,
    #[serde(default)]
    pub headers: Vec<KeyValue>,
    #[serde(default)]
    pub body: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MockServerConfig {
    pub id: String,
    pub name: String,
    pub port: u16,
    #[serde(default)]
    pub routes: Vec<MockRoute>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceData {
    pub collections: Vec<Collection>,
    pub environments: Vec<Environment>,
    pub globals: Vec<EnvVariable>,
    pub active_environment_id: Option<String>,
    pub history: Vec<HistoryEntry>,
    pub cookies: Vec<CookieItem>,
    #[serde(default)]
    pub mock_servers: Vec<MockServerConfig>,
    #[serde(default)]
    pub settings: AppSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestResult {
    pub name: String,
    pub passed: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponseHeader {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponseData {
    pub status: u16,
    pub status_text: String,
    pub duration_ms: u64,
    pub size_bytes: usize,
    pub header_size_bytes: usize,
    pub headers: Vec<HttpResponseHeader>,
    pub cookies: Vec<CookieItem>,
    pub body: String,
    pub is_binary: bool,
    pub content_type: String,
    pub resolved_url: String,
    pub request_headers_sent: Vec<HttpResponseHeader>,
    #[serde(default)]
    pub test_results: Vec<TestResult>,
    #[serde(default)]
    pub script_logs: Vec<String>,
    #[serde(default)]
    pub script_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerConfig {
    pub collection_id: String,
    pub iterations: usize,
    pub delay_ms: u64,
    pub stop_on_error: bool,
    pub active_environment_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerItemResult {
    pub iteration: usize,
    pub request_id: String,
    pub request_name: String,
    pub method: String,
    pub url: String,
    pub status: Option<u16>,
    pub status_text: Option<String>,
    pub duration_ms: u64,
    pub error: Option<String>,
    pub test_results: Vec<TestResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunnerSummary {
    pub collection_name: String,
    pub iterations: usize,
    pub total_requests: usize,
    pub passed_tests: usize,
    pub failed_tests: usize,
    pub total_duration_ms: u64,
    pub results: Vec<RunnerItemResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendRequestPayload {
    pub request: ApiRequest,
    pub active_environment_id: Option<String>,
    pub collection_variables: Vec<EnvVariable>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub kind: String, // "collection" | "environment" | "request"
    pub collection: Option<Collection>,
    pub environment: Option<Environment>,
    pub request: Option<ApiRequest>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_app_settings_default_protocol_backward_compat() {
        let legacy_json = r##"{
            "theme": "dark",
            "accentColor": "#ff6c37",
            "layout": "vertical",
            "sslVerification": true,
            "requestTimeoutMs": 30000,
            "editorFontSize": 13
        }"##;
        let parsed: AppSettings = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(parsed.default_protocol, "https");

        let http_json = r#"{
            "theme": "light",
            "defaultProtocol": "http"
        }"#;
        let parsed_http: AppSettings = serde_json::from_str(http_json).unwrap();
        assert_eq!(parsed_http.default_protocol, "http");
        assert_eq!(parsed_http.theme, "light");
    }
}


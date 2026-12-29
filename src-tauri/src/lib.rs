pub mod codegen;
pub mod cookies;
pub mod http_client;
pub mod import_export;
pub mod mock_server;
pub mod models;
pub mod realtime;
pub mod runner;
pub mod scripting;
pub mod storage;
pub mod variables;

use crate::cookies::merge_cookies;
use crate::mock_server::MockServerManager;
use crate::models::{
    ApiRequest, Collection, EnvVariable, HistoryEntry, HttpResponseData, ImportResult,
    MockServerConfig, RunnerConfig, RunnerSummary, SendRequestPayload, WorkspaceData,
};
use crate::realtime::RealtimeManager;
use crate::scripting::{apply_variable_updates, run_script};
use chrono::Utc;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

pub struct AppState {
    pub workspace: Mutex<WorkspaceData>,
}

#[tauri::command]
fn get_workspace(state: State<'_, AppState>) -> Result<WorkspaceData, String> {
    let guard = state
        .workspace
        .lock()
        .map_err(|_| "Workspace state lock poisoned".to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
fn save_workspace_state(
    data: WorkspaceData,
    state: State<'_, AppState>,
) -> Result<(), String> {
    storage::save_workspace(&data)?;
    let mut guard = state
        .workspace
        .lock()
        .map_err(|_| "Workspace state lock poisoned".to_string())?;
    *guard = data;
    Ok(())
}

#[tauri::command]
async fn send_http_request(
    payload: SendRequestPayload,
    state: State<'_, AppState>,
) -> Result<HttpResponseData, String> {
    let mut all_logs: Vec<String> = Vec::new();
    let mut script_error: Option<String> = None;

    // 1. Run Pre-request script (if present) and persist any variable mutations before HTTP send
    if !payload.request.pre_request_script.trim().is_empty() {
        let mut guard = state
            .workspace
            .lock()
            .map_err(|_| "Workspace state lock poisoned".to_string())?;
        let pre_out = run_script(
            &payload.request.pre_request_script,
            &guard,
            payload.active_environment_id.as_deref(),
            &payload.collection_variables,
            &payload.request,
            None,
        );
        all_logs.extend(pre_out.logs.clone());
        if let Some(err) = &pre_out.error {
            script_error = Some(format!("Pre-request script error: {}", err));
        }
        apply_variable_updates(&mut guard, payload.active_environment_id.as_deref(), &pre_out);
    }

    // 2. Build interpolated variable map and execute HTTP request
    let (vars, stored_cookies, global_ssl_verify, default_protocol) = {
        let guard = state
            .workspace
            .lock()
            .map_err(|_| "Workspace state lock poisoned".to_string())?;
        let vars = variables::build_variable_map(
            &guard,
            payload.active_environment_id.as_deref(),
            &payload.collection_variables,
        );
        (
            vars,
            guard.cookies.clone(),
            guard.settings.ssl_verification,
            guard.settings.default_protocol.clone(),
        )
    };

    let (mut response, captured_cookies) = http_client::execute_request(
        &payload.request,
        &vars,
        &stored_cookies,
        global_ssl_verify,
        &default_protocol,
    )
    .await?;

    // 3. Run Post-response script, merge cookies, append history, and persist workspace
    {
        let mut guard = state
            .workspace
            .lock()
            .map_err(|_| "Workspace state lock poisoned".to_string())?;
        if !captured_cookies.is_empty() {
            merge_cookies(&mut guard.cookies, &captured_cookies);
        }

        if !payload.request.post_response_script.trim().is_empty() {
            let post_out = run_script(
                &payload.request.post_response_script,
                &guard,
                payload.active_environment_id.as_deref(),
                &payload.collection_variables,
                &payload.request,
                Some(&response),
            );
            all_logs.extend(post_out.logs.clone());
            if let Some(err) = &post_out.error {
                script_error = Some(format!("Post-response script error: {}", err));
            }
            response.test_results = post_out.test_results.clone();
            apply_variable_updates(&mut guard, payload.active_environment_id.as_deref(), &post_out);
        }

        response.script_logs = all_logs;
        response.script_error = script_error;

        guard.history.insert(
            0,
            HistoryEntry {
                id: Uuid::new_v4().to_string(),
                timestamp: Utc::now().to_rfc3339(),
                request: payload.request.clone(),
                status: Some(response.status),
                status_text: Some(response.status_text.clone()),
                duration_ms: Some(response.duration_ms),
                size_bytes: Some(response.size_bytes),
            },
        );
        if guard.history.len() > 200 {
            guard.history.truncate(200);
        }
        let _ = storage::save_workspace(&guard);
    }

    Ok(response)
}

#[tauri::command]
async fn run_collection(
    config: RunnerConfig,
    state: State<'_, AppState>,
) -> Result<RunnerSummary, String> {
    let mut ws_clone = {
        let guard = state
            .workspace
            .lock()
            .map_err(|_| "Workspace state lock poisoned".to_string())?;
        guard.clone()
    };

    let summary = runner::execute_collection_run(&config, &mut ws_clone).await?;

    {
        let mut guard = state
            .workspace
            .lock()
            .map_err(|_| "Workspace state lock poisoned".to_string())?;
        *guard = ws_clone;
        let _ = storage::save_workspace(&guard);
    }

    Ok(summary)
}

#[tauri::command]
async fn ws_connect(
    session_id: String,
    url: String,
    headers: Vec<(String, String)>,
    rt: State<'_, RealtimeManager>,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), String> {
    let default_protocol = {
        let guard = state
            .workspace
            .lock()
            .map_err(|_| "Workspace state lock poisoned".to_string())?;
        guard.settings.default_protocol.clone()
    };
    realtime::ws_connect(session_id, url, headers, &default_protocol, &rt, app).await
}

#[tauri::command]
fn ws_send(
    session_id: String,
    message: String,
    rt: State<'_, RealtimeManager>,
) -> Result<(), String> {
    realtime::ws_send(&session_id, message, &rt)
}

#[tauri::command]
fn ws_disconnect(session_id: String, rt: State<'_, RealtimeManager>) -> Result<(), String> {
    realtime::ws_disconnect(&session_id, &rt);
    Ok(())
}

#[tauri::command]
async fn sse_connect(
    session_id: String,
    url: String,
    headers: Vec<(String, String)>,
    rt: State<'_, RealtimeManager>,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), String> {
    let default_protocol = {
        let guard = state
            .workspace
            .lock()
            .map_err(|_| "Workspace state lock poisoned".to_string())?;
        guard.settings.default_protocol.clone()
    };
    realtime::sse_connect(session_id, url, headers, &default_protocol, &rt, app).await
}

#[tauri::command]
fn sse_disconnect(session_id: String, rt: State<'_, RealtimeManager>) -> Result<(), String> {
    realtime::sse_disconnect(&session_id, &rt);
    Ok(())
}

#[tauri::command]
async fn start_mock_server(
    config: MockServerConfig,
    mocks: State<'_, MockServerManager>,
    app: AppHandle,
) -> Result<u16, String> {
    mock_server::start_mock_server(config, &mocks, app).await
}

#[tauri::command]
fn stop_mock_server(
    server_id: String,
    mocks: State<'_, MockServerManager>,
) -> Result<(), String> {
    mock_server::stop_mock_server(&server_id, &mocks);
    Ok(())
}

#[tauri::command]
fn list_running_mocks(mocks: State<'_, MockServerManager>) -> Result<HashMap<String, u16>, String> {
    Ok(mock_server::list_running_mocks(&mocks))
}

#[tauri::command]
fn import_data(raw_text: String) -> Result<ImportResult, String> {
    import_export::import_from_text(&raw_text)
}

#[tauri::command]
fn export_collection(collection: Collection) -> Result<String, String> {
    import_export::export_postman_collection(&collection)
}

#[tauri::command]
fn generate_code_snippet(
    request: ApiRequest,
    language: String,
    active_environment_id: Option<String>,
    collection_variables: Vec<EnvVariable>,
    default_protocol: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let guard = state
        .workspace
        .lock()
        .map_err(|_| "Workspace state lock poisoned".to_string())?;
    let vars = variables::build_variable_map(
        &guard,
        active_environment_id.as_deref(),
        &collection_variables,
    );
    let protocol = default_protocol.unwrap_or_else(|| guard.settings.default_protocol.clone());
    Ok(codegen::generate_code(&request, &language, &vars, &protocol))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_workspace = storage::load_workspace();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle();
            let settings_item = MenuItem::with_id(
                handle,
                "open-settings",
                "Settings...",
                true,
                Some("CmdOrCtrl+,"),
            )?;
            let new_req_item = MenuItem::with_id(
                handle,
                "new-request",
                "New Request",
                true,
                Some("CmdOrCtrl+T"),
            )?;
            let save_item = MenuItem::with_id(
                handle,
                "save-request",
                "Save Request",
                true,
                Some("CmdOrCtrl+S"),
            )?;
            let import_item = MenuItem::with_id(
                handle,
                "open-import",
                "Import...",
                true,
                Some("CmdOrCtrl+O"),
            )?;
            let console_item = MenuItem::with_id(
                handle,
                "toggle-console",
                "Toggle Console",
                true,
                Some("CmdOrCtrl+Alt+C"),
            )?;

            let app_menu = Submenu::with_items(
                handle,
                "Postbean",
                true,
                &[
                    &PredefinedMenuItem::about(handle, Some("About Postbean"), None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &settings_item,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::hide(handle, None)?,
                    &PredefinedMenuItem::hide_others(handle, None)?,
                    &PredefinedMenuItem::show_all(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::quit(handle, Some("Quit Postbean"))?,
                ],
            )?;

            let file_menu = Submenu::with_items(
                handle,
                "File",
                true,
                &[
                    &new_req_item,
                    &save_item,
                    &import_item,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::close_window(handle, None)?,
                ],
            )?;

            let edit_menu = Submenu::with_items(
                handle,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(handle, None)?,
                    &PredefinedMenuItem::redo(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::cut(handle, None)?,
                    &PredefinedMenuItem::copy(handle, None)?,
                    &PredefinedMenuItem::paste(handle, None)?,
                    &PredefinedMenuItem::select_all(handle, None)?,
                ],
            )?;

            let view_menu = Submenu::with_items(
                handle,
                "View",
                true,
                &[&console_item],
            )?;

            let window_menu = Submenu::with_items(
                handle,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(handle, None)?,
                    &PredefinedMenuItem::maximize(handle, None)?,
                ],
            )?;

            let menu = Menu::with_items(
                handle,
                &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu],
            )?;
            app.set_menu(menu)?;

            app.on_menu_event(|app_handle, event| {
                let id = event.id().as_ref();
                match id {
                    "open-settings" | "new-request" | "save-request" | "open-import"
                    | "toggle-console" => {
                        let _ = app_handle.emit("menu-action", id);
                    }
                    _ => {}
                }
            });

            Ok(())
        })
        .manage(AppState {
            workspace: Mutex::new(initial_workspace),
        })
        .manage(RealtimeManager::default())
        .manage(MockServerManager::default())
        .invoke_handler(tauri::generate_handler![
            get_workspace,
            save_workspace_state,
            send_http_request,
            run_collection,
            ws_connect,
            ws_send,
            ws_disconnect,
            sse_connect,
            sse_disconnect,
            start_mock_server,
            stop_mock_server,
            list_running_mocks,
            import_data,
            export_collection,
            generate_code_snippet,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Postbean application");
}

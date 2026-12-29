import { invoke } from "@tauri-apps/api/core";
import type {
  ApiRequest,
  Collection,
  EnvVariable,
  HttpResponseData,
  ImportResult,
  MockServerConfig,
  RunnerConfig,
  RunnerSummary,
  WorkspaceData,
} from "../types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function apiGetWorkspace(): Promise<WorkspaceData> {
  if (!isTauriRuntime()) {
    const raw = localStorage.getItem("postbean_workspace");
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceData;
      if (parsed.settings && !parsed.settings.defaultProtocol) {
        parsed.settings.defaultProtocol = "https";
      }
      return parsed;
    }
    return {
      collections: [],
      environments: [],
      globals: [],
      activeEnvironmentId: null,
      history: [],
      cookies: [],
      mockServers: [],
      settings: {
        theme: "dark",
        accentColor: "#ff6c37",
        layout: "vertical",
        defaultProtocol: "https",
        sslVerification: true,
        requestTimeoutMs: 30000,
        editorFontSize: 13,
      },
    };
  }
  return invoke<WorkspaceData>("get_workspace");
}

export async function apiSaveWorkspace(data: WorkspaceData): Promise<void> {
  if (!isTauriRuntime()) {
    localStorage.setItem("postbean_workspace", JSON.stringify(data));
    return;
  }
  return invoke("save_workspace_state", { data });
}

export async function apiSendHttpRequest(
  request: ApiRequest,
  activeEnvironmentId: string | null,
  collectionVariables: EnvVariable[]
): Promise<HttpResponseData> {
  if (!isTauriRuntime()) {
    throw new Error("HTTP execution requires the Postbean Tauri desktop runtime.");
  }
  return invoke<HttpResponseData>("send_http_request", {
    payload: {
      request,
      activeEnvironmentId,
      collectionVariables,
    },
  });
}

export async function apiRunCollection(config: RunnerConfig): Promise<RunnerSummary> {
  if (!isTauriRuntime()) {
    throw new Error("Collection Runner requires the Postbean Tauri desktop runtime.");
  }
  return invoke<RunnerSummary>("run_collection", { config });
}

export async function apiWsConnect(
  sessionId: string,
  url: string,
  headers: [string, string][]
): Promise<void> {
  return invoke("ws_connect", { sessionId, url, headers });
}

export async function apiWsSend(sessionId: string, message: string): Promise<void> {
  return invoke("ws_send", { sessionId, message });
}

export async function apiWsDisconnect(sessionId: string): Promise<void> {
  return invoke("ws_disconnect", { sessionId });
}

export async function apiSseConnect(
  sessionId: string,
  url: string,
  headers: [string, string][]
): Promise<void> {
  return invoke("sse_connect", { sessionId, url, headers });
}

export async function apiSseDisconnect(sessionId: string): Promise<void> {
  return invoke("sse_disconnect", { sessionId });
}

export async function apiStartMockServer(config: MockServerConfig): Promise<number> {
  return invoke<number>("start_mock_server", { config });
}

export async function apiStopMockServer(serverId: string): Promise<void> {
  return invoke("stop_mock_server", { serverId });
}

export async function apiListRunningMocks(): Promise<Record<string, number>> {
  if (!isTauriRuntime()) return {};
  return invoke<Record<string, number>>("list_running_mocks");
}

export async function apiImportData(rawText: string): Promise<ImportResult> {
  if (!isTauriRuntime()) {
    throw new Error("Import requires the Postbean Tauri desktop runtime.");
  }
  return invoke<ImportResult>("import_data", { rawText });
}

export async function apiExportCollection(collection: Collection): Promise<string> {
  if (!isTauriRuntime()) {
    return JSON.stringify(collection, null, 2);
  }
  return invoke<string>("export_collection", { collection });
}

export async function apiGenerateCode(
  request: ApiRequest,
  language: string,
  activeEnvironmentId: string | null,
  collectionVariables: EnvVariable[],
  defaultProtocol: "http" | "https" = "https"
): Promise<string> {
  if (!isTauriRuntime()) {
    const trimmed = request.url.trim();
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
    const url = !trimmed || hasScheme ? trimmed : `${defaultProtocol}://${trimmed.replace(/^\/\//, "")}`;
    return `curl --request ${request.method} '${url}'`;
  }
  return invoke<string>("generate_code_snippet", {
    request,
    language,
    activeEnvironmentId,
    collectionVariables,
    defaultProtocol,
  });
}

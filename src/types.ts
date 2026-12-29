export interface KeyValue {
  id: string;
  key: string;
  value: string;
  description: string;
  enabled: boolean;
  fieldType: "text" | "file" | string;
}

export type AuthConfig =
  | { type: "none" }
  | { type: "inherit" }
  | { type: "bearer"; token: string }
  | { type: "basic"; username: string; password: string }
  | { type: "apiKey"; key: string; value: string; addTo: "header" | "query" };

export interface GraphqlBody {
  query: string;
  variables: string;
}

export interface BodyConfig {
  mode: "none" | "form-data" | "urlencoded" | "raw" | "binary" | "graphql";
  raw: string;
  rawLanguage: "json" | "text" | "javascript" | "html" | "xml";
  formData: KeyValue[];
  urlencoded: KeyValue[];
  binaryPath: string;
  graphql: GraphqlBody;
}

export interface RequestSettings {
  followRedirects: boolean;
  maxRedirects: number;
  verifySsl: boolean;
  timeoutMs: number;
  encodeUrl: boolean;
}

export interface ApiRequest {
  id: string;
  name: string;
  method: string;
  url: string;
  params: KeyValue[];
  headers: KeyValue[];
  auth: AuthConfig;
  body: BodyConfig;
  preRequestScript: string;
  postResponseScript: string;
  settings: RequestSettings;
  description: string;
}

export type CollectionItem =
  | {
      itemType: "folder";
      id: string;
      name: string;
      description: string;
      items: CollectionItem[];
    }
  | {
      itemType: "request";
      id: string;
      request: ApiRequest;
    };

export interface Collection {
  id: string;
  name: string;
  description: string;
  items: CollectionItem[];
  variables: EnvVariable[];
}

export interface EnvVariable {
  id: string;
  key: string;
  initialValue: string;
  currentValue: string;
  varType: "default" | "secret";
  enabled: boolean;
}

export interface Environment {
  id: string;
  name: string;
  variables: EnvVariable[];
}

export interface CookieItem {
  id: string;
  domain: string;
  path: string;
  name: string;
  value: string;
  expires?: string | null;
  httpOnly: boolean;
  secure: boolean;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  request: ApiRequest;
  status?: number | null;
  statusText?: string | null;
  durationMs?: number | null;
  sizeBytes?: number | null;
}

export interface AppSettings {
  theme: "dark" | "light";
  accentColor: string;
  layout: "vertical" | "horizontal";
  defaultProtocol: "http" | "https";
  sslVerification: boolean;
  requestTimeoutMs: number;
  editorFontSize: number;
}

export interface MockRoute {
  id: string;
  method: string;
  path: string;
  status: number;
  delayMs: number;
  headers: KeyValue[];
  body: string;
  enabled: boolean;
}

export interface MockServerConfig {
  id: string;
  name: string;
  port: number;
  routes: MockRoute[];
}

export interface MockRequestLog {
  serverId: string;
  method: string;
  path: string;
  status: number;
  matched: boolean;
  timestamp: string;
}

export interface WorkspaceData {
  collections: Collection[];
  environments: Environment[];
  globals: EnvVariable[];
  activeEnvironmentId: string | null;
  history: HistoryEntry[];
  cookies: CookieItem[];
  mockServers: MockServerConfig[];
  settings: AppSettings;
}

export interface TestResult {
  name: string;
  passed: boolean;
  error?: string | null;
}

export interface HttpResponseHeader {
  key: string;
  value: string;
}

export interface HttpResponseData {
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  headerSizeBytes: number;
  headers: HttpResponseHeader[];
  cookies: CookieItem[];
  body: string;
  isBinary: boolean;
  contentType: string;
  resolvedUrl: string;
  requestHeadersSent: HttpResponseHeader[];
  testResults: TestResult[];
  scriptLogs: string[];
  scriptError?: string | null;
}

export interface RunnerConfig {
  collectionId: string;
  iterations: number;
  delayMs: number;
  stopOnError: boolean;
  activeEnvironmentId: string | null;
}

export interface RunnerItemResult {
  iteration: number;
  requestId: string;
  requestName: string;
  method: string;
  url: string;
  status?: number | null;
  statusText?: string | null;
  durationMs: number;
  error?: string | null;
  testResults: TestResult[];
}

export interface RunnerSummary {
  collectionName: string;
  iterations: number;
  totalRequests: number;
  passedTests: number;
  failedTests: number;
  totalDurationMs: number;
  results: RunnerItemResult[];
}

export interface RealtimeEventPayload {
  sessionId: string;
  protocol: "ws" | "sse";
  kind: "connected" | "message" | "sent" | "error" | "closed";
  data: string;
  eventName?: string | null;
  timestamp: string;
}

export interface ImportResult {
  kind: "collection" | "environment" | "request";
  collection?: Collection | null;
  environment?: Environment | null;
  request?: ApiRequest | null;
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  method: string;
  url: string;
  status?: number;
  statusText?: string;
  durationMs?: number;
  error?: string;
  requestHeaders: HttpResponseHeader[];
  responseHeaders: HttpResponseHeader[];
  responseBodyPreview: string;
  scriptLogs?: string[];
}

export type WorkbenchTab =
  | {
      id: string;
      kind: "request";
      request: ApiRequest;
      collectionId?: string;
      dirty: boolean;
      loading: boolean;
      response?: HttpResponseData;
      error?: string;
    }
  | {
      id: string;
      kind: "environment";
      environmentId: string;
    }
  | {
      id: string;
      kind: "globals";
    }
  | {
      id: string;
      kind: "runner";
      collectionId: string;
    }
  | {
      id: string;
      kind: "realtime";
      protocol: "ws" | "sse";
      sessionId: string;
      name: string;
    }
  | {
      id: string;
      kind: "mock";
      serverId: string;
    };

export function uid(): string {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createEmptyRequest(name = "New Request"): ApiRequest {
  return {
    id: uid(),
    name,
    method: "GET",
    url: "",
    params: [],
    headers: [],
    auth: { type: "none" },
    body: {
      mode: "none",
      raw: "",
      rawLanguage: "json",
      formData: [],
      urlencoded: [],
      binaryPath: "",
      graphql: { query: "", variables: "{}" },
    },
    preRequestScript: "",
    postResponseScript: "",
    settings: {
      followRedirects: true,
      maxRedirects: 10,
      verifySsl: true,
      timeoutMs: 30000,
      encodeUrl: true,
    },
    description: "",
  };
}

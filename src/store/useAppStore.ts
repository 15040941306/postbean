import { create } from "zustand";
import {
  apiExportCollection,
  apiGetWorkspace,
  apiImportData,
  apiListRunningMocks,
  apiSaveWorkspace,
  apiSendHttpRequest,
  apiStartMockServer,
  apiStopMockServer,
} from "../api/tauri";
import {
  type ApiRequest,
  type AppSettings,
  type Collection,
  type CollectionItem,
  type ConsoleLogEntry,
  type CookieItem,
  type Environment,
  type EnvVariable,
  type MockRequestLog,
  type MockServerConfig,
  type WorkbenchTab,
  type WorkspaceData,
  createEmptyRequest,
  uid,
} from "../types";

export type RailSection = "collections" | "environments" | "history" | "mocks";

interface AppStore {
  workspace: WorkspaceData;
  loaded: boolean;
  activeRail: RailSection;
  sidebarCollapsed: boolean;
  tabs: WorkbenchTab[];
  activeTabId: string | null;
  consoleLogs: ConsoleLogEntry[];
  runningMocks: Record<string, number>;
  mockLogs: MockRequestLog[];
  consoleOpen: boolean;
  codeDrawerOpen: boolean;
  importModalOpen: boolean;
  cookieModalOpen: boolean;
  settingsModalOpen: boolean;
  quickLookOpen: boolean;
  toastMessage: string | null;

  init: () => Promise<void>;
  persist: () => Promise<void>;
  showToast: (msg: string) => void;

  setActiveRail: (rail: RailSection) => void;
  toggleSidebar: () => void;
  setConsoleOpen: (open: boolean) => void;
  setCodeDrawerOpen: (open: boolean) => void;
  setImportModalOpen: (open: boolean) => void;
  setCookieModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setQuickLookOpen: (open: boolean) => void;

  // Tabs
  openNewRequestTab: () => void;
  openRequestInTab: (request: ApiRequest, collectionId?: string) => void;
  openEnvironmentTab: (envId: string) => void;
  openGlobalsTab: () => void;
  openRunnerTab: (collectionId: string) => void;
  openRealtimeTab: (protocol: "ws" | "sse") => void;
  openMockTab: (serverId: string) => void;
  setActiveTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  updateActiveRequest: (updater: (req: ApiRequest) => ApiRequest) => void;
  saveActiveRequest: () => Promise<void>;
  sendActiveRequest: () => Promise<void>;

  // Collections
  createCollection: (name: string) => Promise<void>;
  renameCollection: (collectionId: string, name: string) => Promise<void>;
  deleteCollection: (collectionId: string) => Promise<void>;
  addRequestToCollection: (collectionId: string, folderId?: string) => Promise<void>;
  addFolderToCollection: (collectionId: string, name: string, parentFolderId?: string) => Promise<void>;
  deleteCollectionItem: (collectionId: string, itemId: string) => Promise<void>;
  duplicateCollectionRequest: (collectionId: string, req: ApiRequest) => Promise<void>;
  exportCollectionJson: (collectionId: string) => Promise<string>;

  // Environments & Globals
  createEnvironment: (name: string) => Promise<void>;
  deleteEnvironment: (envId: string) => Promise<void>;
  setActiveEnvironment: (envId: string | null) => Promise<void>;
  updateEnvironment: (envId: string, updater: (env: Environment) => Environment) => Promise<void>;
  updateGlobals: (vars: EnvVariable[]) => Promise<void>;

  // History, Cookies, Settings, Import
  clearHistory: () => Promise<void>;
  addCookie: (cookie: CookieItem) => Promise<void>;
  deleteCookie: (cookieId: string) => Promise<void>;
  clearCookies: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  importFromText: (rawText: string) => Promise<string>;
  // Mock Servers
  createMockServer: (name: string, port: number) => Promise<void>;
  updateMockServer: (serverId: string, updater: (m: MockServerConfig) => MockServerConfig) => Promise<void>;
  deleteMockServer: (serverId: string) => Promise<void>;
  startMock: (serverId: string) => Promise<void>;
  stopMock: (serverId: string) => Promise<void>;
  appendMockLog: (log: MockRequestLog) => void;
  clearMockLogs: (serverId: string) => void;
  refreshWorkspace: () => Promise<void>;

  clearConsoleLogs: () => void;
}

function applyAccentColor(hex: string) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#ff6c37";
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const dr = Math.max(0, Math.round(r * 0.86));
  const dg = Math.max(0, Math.round(g * 0.86));
  const db = Math.max(0, Math.round(b * 0.86));
  const hover = `#${dr.toString(16).padStart(2, "0")}${dg.toString(16).padStart(2, "0")}${db.toString(16).padStart(2, "0")}`;
  const root = document.documentElement.style;
  root.setProperty("--brand", clean);
  root.setProperty("--brand-hover", hover);
  root.setProperty("--brand-soft", `rgba(${r}, ${g}, ${b}, 0.14)`);
}

const defaultWorkspace: WorkspaceData = {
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

function updateRequestInItems(items: CollectionItem[], target: ApiRequest): [CollectionItem[], boolean] {
  let found = false;
  const next = items.map((item) => {
    if (item.itemType === "request" && item.request.id === target.id) {
      found = true;
      return { ...item, request: target };
    }
    if (item.itemType === "folder") {
      const [sub, subFound] = updateRequestInItems(item.items, target);
      if (subFound) {
        found = true;
        return { ...item, items: sub };
      }
    }
    return item;
  });
  return [next, found];
}

function addItemToFolder(
  items: CollectionItem[],
  folderId: string,
  newItem: CollectionItem
): CollectionItem[] {
  return items.map((item) => {
    if (item.itemType === "folder") {
      if (item.id === folderId) {
        return { ...item, items: [...item.items, newItem] };
      }
      return { ...item, items: addItemToFolder(item.items, folderId, newItem) };
    }
    return item;
  });
}

function removeItemRecursive(items: CollectionItem[], itemId: string): CollectionItem[] {
  return items
    .filter((item) => item.id !== itemId)
    .map((item) =>
      item.itemType === "folder"
        ? { ...item, items: removeItemRecursive(item.items, itemId) }
        : item
    );
}

function findFirstRequest(collections: Collection[]): { req: ApiRequest; colId: string } | null {
  for (const col of collections) {
    const walk = (items: CollectionItem[]): ApiRequest | null => {
      for (const it of items) {
        if (it.itemType === "request") return it.request;
        const nested = walk(it.items);
        if (nested) return nested;
      }
      return null;
    };
    const found = walk(col.items);
    if (found) return { req: found, colId: col.id };
  }
  return null;
}

export const useAppStore = create<AppStore>((set, get) => ({
  workspace: defaultWorkspace,
  loaded: false,
  activeRail: "collections",
  sidebarCollapsed: false,
  tabs: [],
  activeTabId: null,
  consoleLogs: [],
  runningMocks: {},
  mockLogs: [],
  consoleOpen: false,
  codeDrawerOpen: false,
  importModalOpen: false,
  cookieModalOpen: false,
  settingsModalOpen: false,
  quickLookOpen: false,
  toastMessage: null,

  init: async () => {
    try {
      const ws = await apiGetWorkspace();
      if (!ws.mockServers) ws.mockServers = [];
      if (!ws.settings.accentColor) ws.settings.accentColor = "#ff6c37";
      if (!ws.settings.defaultProtocol) ws.settings.defaultProtocol = "https";
      const runningMocks = await apiListRunningMocks().catch(() => ({}));
      document.documentElement.setAttribute("data-theme", ws.settings.theme || "dark");
      applyAccentColor(ws.settings.accentColor);
      const first = findFirstRequest(ws.collections);
      const initialTabs: WorkbenchTab[] = first
        ? [
            {
              id: `req-${first.req.id}`,
              kind: "request",
              request: structuredClone(first.req),
              collectionId: first.colId,
              dirty: false,
              loading: false,
            },
          ]
        : [
            {
              id: `req-${uid()}`,
              kind: "request",
              request: createEmptyRequest("Untitled Request"),
              dirty: false,
              loading: false,
            },
          ];

      set({
        workspace: ws,
        runningMocks,
        loaded: true,
        tabs: initialTabs,
        activeTabId: initialTabs[0].id,
      });
    } catch (e) {
      console.error("Failed to load workspace:", e);
      const fallbackTab: WorkbenchTab = {
        id: `req-${uid()}`,
        kind: "request",
        request: createEmptyRequest("Untitled Request"),
        dirty: false,
        loading: false,
      };
      set({ loaded: true, tabs: [fallbackTab], activeTabId: fallbackTab.id });
    }
  },

  persist: async () => {
    try {
      await apiSaveWorkspace(get().workspace);
    } catch (e) {
      console.error("Failed to save workspace:", e);
    }
  },

  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      if (get().toastMessage === msg) {
        set({ toastMessage: null });
      }
    }, 2600);
  },

  setActiveRail: (rail) => set({ activeRail: rail, sidebarCollapsed: false }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setConsoleOpen: (open) => set({ consoleOpen: open }),
  setCodeDrawerOpen: (open) => set({ codeDrawerOpen: open }),
  setImportModalOpen: (open) => set({ importModalOpen: open }),
  setCookieModalOpen: (open) => set({ cookieModalOpen: open }),
  setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
  setQuickLookOpen: (open) => set({ quickLookOpen: open }),

  openNewRequestTab: () => {
    const req = createEmptyRequest("Untitled Request");
    const tab: WorkbenchTab = {
      id: `req-${req.id}`,
      kind: "request",
      request: req,
      dirty: true,
      loading: false,
    };
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
  },

  openRequestInTab: (request, collectionId) => {
    const existing = get().tabs.find(
      (t) => t.kind === "request" && t.request.id === request.id
    );
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }
    const tab: WorkbenchTab = {
      id: `req-${request.id}-${uid().slice(0, 4)}`,
      kind: "request",
      request: structuredClone(request),
      collectionId,
      dirty: false,
      loading: false,
    };
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
  },

  openEnvironmentTab: (envId) => {
    const existing = get().tabs.find(
      (t) => t.kind === "environment" && t.environmentId === envId
    );
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }
    const tab: WorkbenchTab = {
      id: `env-${envId}`,
      kind: "environment",
      environmentId: envId,
    };
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
  },

  openGlobalsTab: () => {
    const existing = get().tabs.find((t) => t.kind === "globals");
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }
    const tab: WorkbenchTab = { id: "globals", kind: "globals" };
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
  },

  openRunnerTab: (collectionId) => {
    const existing = get().tabs.find(
      (t) => t.kind === "runner" && t.collectionId === collectionId
    );
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }
    const tab: WorkbenchTab = {
      id: `runner-${collectionId}`,
      kind: "runner",
      collectionId,
    };
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
  },

  openRealtimeTab: (protocol) => {
    const sessionId = uid();
    const tab: WorkbenchTab = {
      id: `rt-${sessionId}`,
      kind: "realtime",
      protocol,
      sessionId,
      name: protocol === "ws" ? "WebSocket Request" : "SSE Stream",
    };
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
  },

  openMockTab: (serverId) => {
    const existing = get().tabs.find(
      (t) => t.kind === "mock" && t.serverId === serverId
    );
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }
    const tab: WorkbenchTab = {
      id: `mock-${serverId}`,
      kind: "mock",
      serverId,
    };
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
  },

  setActiveTab: (tabId) => set({ activeTabId: tabId }),

  closeTab: (tabId) => {
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.id === tabId);
      const next = s.tabs.filter((t) => t.id !== tabId);
      let nextActive = s.activeTabId;
      if (s.activeTabId === tabId) {
        if (next.length === 0) {
          nextActive = null;
        } else {
          nextActive = next[Math.min(idx, next.length - 1)].id;
        }
      }
      return { tabs: next, activeTabId: nextActive };
    });
  },

  updateActiveRequest: (updater) => {
    const { activeTabId } = get();
    if (!activeTabId) return;
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === activeTabId && t.kind === "request"
          ? { ...t, request: updater(t.request), dirty: true }
          : t
      ),
    }));
  },

  saveActiveRequest: async () => {
    const { tabs, activeTabId, workspace } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab || tab.kind !== "request") return;

    let updated = false;
    let nextCollections = workspace.collections.map((col) => {
      const [items, found] = updateRequestInItems(col.items, tab.request);
      if (found) {
        updated = true;
        return { ...col, items };
      }
      return col;
    });

    let assignedCollectionId = tab.collectionId;
    if (!updated) {
      if (nextCollections.length === 0) {
        const newCol: Collection = {
          id: uid(),
          name: "My Collection",
          description: "",
          variables: [],
          items: [{ itemType: "request", id: tab.request.id, request: structuredClone(tab.request) }],
        };
        nextCollections = [newCol];
        assignedCollectionId = newCol.id;
      } else {
        const targetColId = assignedCollectionId || nextCollections[0].id;
        assignedCollectionId = targetColId;
        nextCollections = nextCollections.map((col) =>
          col.id === targetColId
            ? {
                ...col,
                items: [
                  ...col.items,
                  { itemType: "request", id: tab.request.id, request: structuredClone(tab.request) },
                ],
              }
            : col
        );
      }
    }

    set((s) => ({
      workspace: { ...s.workspace, collections: nextCollections },
      tabs: s.tabs.map((t) =>
        t.id === activeTabId && t.kind === "request"
          ? { ...t, dirty: false, collectionId: assignedCollectionId }
          : t
      ),
    }));
    await get().persist();
    get().showToast("Request saved");
  },

  sendActiveRequest: async () => {
    const { tabs, activeTabId, workspace } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab || tab.kind !== "request") return;

    const col = workspace.collections.find((c) => c.id === tab.collectionId);
    const colVars = col?.variables || [];

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === activeTabId && t.kind === "request"
          ? { ...t, loading: true, error: undefined }
          : t
      ),
    }));

    try {
      const resp = await apiSendHttpRequest(
        tab.request,
        workspace.activeEnvironmentId,
        colVars
      );
      // Reload workspace to pick up updated history & captured cookies from Rust backend
      const freshWs = await apiGetWorkspace();

      const logEntry: ConsoleLogEntry = {
        id: uid(),
        timestamp: new Date().toLocaleTimeString(),
        method: tab.request.method,
        url: resp.resolvedUrl,
        status: resp.status,
        statusText: resp.statusText,
        durationMs: resp.durationMs,
        requestHeaders: resp.requestHeadersSent,
        responseHeaders: resp.headers,
        responseBodyPreview: resp.isBinary ? "[Binary data]" : resp.body.slice(0, 2000),
        scriptLogs: resp.scriptLogs,
      };

      set((s) => ({
        workspace: {
          ...s.workspace,
          environments: freshWs.environments,
          globals: freshWs.globals,
          history: freshWs.history,
          cookies: freshWs.cookies,
        },
        consoleLogs: [logEntry, ...s.consoleLogs].slice(0, 100),
        tabs: s.tabs.map((t) =>
          t.id === activeTabId && t.kind === "request"
            ? { ...t, loading: false, response: resp, error: undefined }
            : t
        ),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const logEntry: ConsoleLogEntry = {
        id: uid(),
        timestamp: new Date().toLocaleTimeString(),
        method: tab.request.method,
        url: tab.request.url,
        error: msg,
        requestHeaders: [],
        responseHeaders: [],
        responseBodyPreview: "",
      };
      set((s) => ({
        consoleLogs: [logEntry, ...s.consoleLogs].slice(0, 100),
        tabs: s.tabs.map((t) =>
          t.id === activeTabId && t.kind === "request"
            ? { ...t, loading: false, error: msg }
            : t
        ),
      }));
    }
  },

  createCollection: async (name) => {
    const col: Collection = {
      id: uid(),
      name: name.trim() || "New Collection",
      description: "",
      items: [],
      variables: [],
    };
    set((s) => ({
      workspace: { ...s.workspace, collections: [...s.workspace.collections, col] },
    }));
    await get().persist();
  },

  renameCollection: async (collectionId, name) => {
    set((s) => ({
      workspace: {
        ...s.workspace,
        collections: s.workspace.collections.map((c) =>
          c.id === collectionId ? { ...c, name } : c
        ),
      },
    }));
    await get().persist();
  },

  deleteCollection: async (collectionId) => {
    set((s) => ({
      workspace: {
        ...s.workspace,
        collections: s.workspace.collections.filter((c) => c.id !== collectionId),
      },
    }));
    await get().persist();
  },

  addRequestToCollection: async (collectionId, folderId) => {
    const req = createEmptyRequest("New Request");
    const newItem: CollectionItem = { itemType: "request", id: req.id, request: req };
    set((s) => ({
      workspace: {
        ...s.workspace,
        collections: s.workspace.collections.map((c) => {
          if (c.id !== collectionId) return c;
          return {
            ...c,
            items: folderId
              ? addItemToFolder(c.items, folderId, newItem)
              : [...c.items, newItem],
          };
        }),
      },
    }));
    await get().persist();
    get().openRequestInTab(req, collectionId);
  },

  addFolderToCollection: async (collectionId, name, parentFolderId) => {
    const folder: CollectionItem = {
      itemType: "folder",
      id: uid(),
      name: name.trim() || "New Folder",
      description: "",
      items: [],
    };
    set((s) => ({
      workspace: {
        ...s.workspace,
        collections: s.workspace.collections.map((c) => {
          if (c.id !== collectionId) return c;
          return {
            ...c,
            items: parentFolderId
              ? addItemToFolder(c.items, parentFolderId, folder)
              : [...c.items, folder],
          };
        }),
      },
    }));
    await get().persist();
  },

  deleteCollectionItem: async (collectionId, itemId) => {
    set((s) => ({
      workspace: {
        ...s.workspace,
        collections: s.workspace.collections.map((c) =>
          c.id === collectionId ? { ...c, items: removeItemRecursive(c.items, itemId) } : c
        ),
      },
    }));
    await get().persist();
  },

  duplicateCollectionRequest: async (collectionId, req) => {
    const copy: ApiRequest = {
      ...structuredClone(req),
      id: uid(),
      name: `${req.name} Copy`,
    };
    const newItem: CollectionItem = { itemType: "request", id: copy.id, request: copy };
    set((s) => ({
      workspace: {
        ...s.workspace,
        collections: s.workspace.collections.map((c) =>
          c.id === collectionId ? { ...c, items: [...c.items, newItem] } : c
        ),
      },
    }));
    await get().persist();
    get().openRequestInTab(copy, collectionId);
  },

  exportCollectionJson: async (collectionId) => {
    const col = get().workspace.collections.find((c) => c.id === collectionId);
    if (!col) throw new Error("Collection not found");
    return apiExportCollection(col);
  },

  createEnvironment: async (name) => {
    const env: Environment = {
      id: uid(),
      name: name.trim() || "New Environment",
      variables: [],
    };
    set((s) => ({
      workspace: { ...s.workspace, environments: [...s.workspace.environments, env] },
    }));
    await get().persist();
    get().openEnvironmentTab(env.id);
  },

  deleteEnvironment: async (envId) => {
    set((s) => ({
      workspace: {
        ...s.workspace,
        environments: s.workspace.environments.filter((e) => e.id !== envId),
        activeEnvironmentId:
          s.workspace.activeEnvironmentId === envId ? null : s.workspace.activeEnvironmentId,
      },
      tabs: s.tabs.filter((t) => !(t.kind === "environment" && t.environmentId === envId)),
    }));
    await get().persist();
  },

  setActiveEnvironment: async (envId) => {
    set((s) => ({
      workspace: { ...s.workspace, activeEnvironmentId: envId },
    }));
    await get().persist();
  },

  updateEnvironment: async (envId, updater) => {
    set((s) => ({
      workspace: {
        ...s.workspace,
        environments: s.workspace.environments.map((e) => (e.id === envId ? updater(e) : e)),
      },
    }));
    await get().persist();
  },

  updateGlobals: async (vars) => {
    set((s) => ({
      workspace: { ...s.workspace, globals: vars },
    }));
    await get().persist();
  },

  clearHistory: async () => {
    set((s) => ({ workspace: { ...s.workspace, history: [] } }));
    await get().persist();
    get().showToast("History cleared");
  },

  addCookie: async (cookie) => {
    set((s) => ({
      workspace: { ...s.workspace, cookies: [...s.workspace.cookies, cookie] },
    }));
    await get().persist();
  },

  deleteCookie: async (cookieId) => {
    set((s) => ({
      workspace: {
        ...s.workspace,
        cookies: s.workspace.cookies.filter((c) => c.id !== cookieId),
      },
    }));
    await get().persist();
  },

  clearCookies: async () => {
    set((s) => ({ workspace: { ...s.workspace, cookies: [] } }));
    await get().persist();
    get().showToast("All cookies cleared");
  },

  updateSettings: async (patch) => {
    set((s) => {
      const nextSettings = { ...s.workspace.settings, ...patch };
      if (patch.theme) {
        document.documentElement.setAttribute("data-theme", patch.theme);
      }
      if (patch.accentColor) {
        applyAccentColor(patch.accentColor);
      }
      return { workspace: { ...s.workspace, settings: nextSettings } };
    });
    await get().persist();
  },

  importFromText: async (rawText) => {
    const res = await apiImportData(rawText);
    if (res.kind === "collection" && res.collection) {
      set((s) => ({
        workspace: {
          ...s.workspace,
          collections: [...s.workspace.collections, res.collection!],
        },
      }));
      await get().persist();
      get().showToast(`Imported collection "${res.collection.name}"`);
      return `Imported collection "${res.collection.name}"`;
    }
    if (res.kind === "environment" && res.environment) {
      set((s) => ({
        workspace: {
          ...s.workspace,
          environments: [...s.workspace.environments, res.environment!],
        },
      }));
      await get().persist();
      get().openEnvironmentTab(res.environment.id);
      get().showToast(`Imported environment "${res.environment.name}"`);
      return `Imported environment "${res.environment.name}"`;
    }
    if (res.kind === "request" && res.request) {
      get().openRequestInTab(res.request);
      get().showToast("Imported cURL request");
      return "Imported cURL request";
    }
    throw new Error("Nothing imported.");
  },

  createMockServer: async (name, port) => {
    const server: MockServerConfig = {
      id: uid(),
      name: name.trim() || "New Mock Server",
      port: port || 3456,
      routes: [
        {
          id: uid(),
          method: "GET",
          path: "/api/example",
          status: 200,
          delayMs: 0,
          headers: [
            {
              id: uid(),
              key: "Content-Type",
              value: "application/json",
              description: "",
              enabled: true,
              fieldType: "text",
            },
          ],
          body: '{\n  "message": "Hello from Postbean Mock Server"\n}',
          enabled: true,
        },
      ],
    };
    set((s) => ({
      workspace: {
        ...s.workspace,
        mockServers: [...(s.workspace.mockServers || []), server],
      },
    }));
    await get().persist();
    get().openMockTab(server.id);
  },

  updateMockServer: async (serverId, updater) => {
    set((s) => ({
      workspace: {
        ...s.workspace,
        mockServers: (s.workspace.mockServers || []).map((m) =>
          m.id === serverId ? updater(m) : m
        ),
      },
    }));
    await get().persist();
  },

  deleteMockServer: async (serverId) => {
    try {
      await apiStopMockServer(serverId);
    } catch {
      // ignore if not running
    }
    set((s) => {
      const nextRunning = { ...s.runningMocks };
      delete nextRunning[serverId];
      return {
        runningMocks: nextRunning,
        workspace: {
          ...s.workspace,
          mockServers: (s.workspace.mockServers || []).filter((m) => m.id !== serverId),
        },
        tabs: s.tabs.filter((t) => !(t.kind === "mock" && t.serverId === serverId)),
      };
    });
    await get().persist();
  },

  startMock: async (serverId) => {
    const srv = (get().workspace.mockServers || []).find((m) => m.id === serverId);
    if (!srv) return;
    const port = await apiStartMockServer(srv);
    set((s) => ({
      runningMocks: { ...s.runningMocks, [serverId]: port },
    }));
    get().showToast(`Mock server running at http://127.0.0.1:${port}`);
  },

  stopMock: async (serverId) => {
    await apiStopMockServer(serverId);
    set((s) => {
      const next = { ...s.runningMocks };
      delete next[serverId];
      return { runningMocks: next };
    });
    get().showToast("Mock server stopped");
  },

  appendMockLog: (log) => {
    set((s) => ({
      mockLogs: [log, ...s.mockLogs].slice(0, 200),
    }));
  },

  clearMockLogs: (serverId) => {
    set((s) => ({
      mockLogs: s.mockLogs.filter((l) => l.serverId !== serverId),
    }));
  },

  refreshWorkspace: async () => {
    const fresh = await apiGetWorkspace();
    if (!fresh.mockServers) fresh.mockServers = [];
    if (!fresh.settings.defaultProtocol) fresh.settings.defaultProtocol = "https";
    set({ workspace: fresh });
  },

  clearConsoleLogs: () => set({ consoleLogs: [] }),
}));

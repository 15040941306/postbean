# Postbean — Postman Desktop v12.41.1 Clean-Room Specification & Rebuild Ledger

> **Target**: `/Applications/Postman.app` (`com.postmanlabs.mac`, v12.41.1)  
> **Mode**: Clean-Room (`craft-anything-cli --clean-room`, project `.craft/postman.cany`)  
> **Scope**: Full local offline Postman feature & UI parity — explicitly **excluding** Account, Sign-In, Cloud Sync, Workspaces Cloud, and Team Collaboration.  
> **Architecture**: Tauri 2 (Rust backend for HTTP engine, persistence, cookies, import/export, variable interpolation, and future script/protocol engines; React + TypeScript + Vite frontend for 1:1 Postman UI parity).

---

## 1. Visual & Layout Specification (1:1 Postman Desktop UI)

Postman Desktop's layout is divided into 5 distinct chrome regions:

### 1.1 Top Header Bar (`height: 44px`)
- **Left**: App icon (`Postbean` orange badge), Workspace selector (`My Workspace` — local offline workspace switcher), `Home`, `Workspaces`, `API Network` (replaced/omitted for offline; replaced with local `Scratchpad / Offline` indicator).
- **Center**: Global Search bar (`Search Postbean`, `⌘K`) — fuzzy search across Collections, Folders, Requests, Environments, and History.
- **Right**: `Import` button, Settings gear (`⌘,`), Theme toggle (`Light` / `Dark` matching Postman's `#FFFFFF` / `#212121` palettes). *(Account / Sync / Invite buttons omitted per requirement.)*

### 1.2 Left Activity Rail (`width: 68px`)
Vertical icon + label rail:
1. **Collections** (Folder tree icon)
2. **Environments** (Layers/box icon)
3. **History** (Clock icon)
4. **APIs** *(Phase 2 — OpenAPI/Schema viewer)*
5. **Mock Servers** *(Phase 2 — local Rust HTTP mock server)*
6. **Flows / Runner** *(Phase 2 — Collection Runner)*

### 1.3 Left Sidebar (`width: 280px`, collapsible & resizable)
- **Header**: Active rail title + `+` New button + `Import` button + Filter input (`Filter collections` / `Filter environments` / `Filter history`).
- **Collections View**:
  - Recursive tree: Collection → Folder → Request.
  - Each request displays color-coded HTTP method badge (`GET` `#007F31`/`#6BDD9A`, `POST` `#AD7A03`/`#FFE47E`, `PUT` `#0053B8`/`#74AEF6`, `PATCH` `#623497`/`#C0A8E1`, `DELETE` `#8E1A10`/`#F79A8E`, `HEAD` `#007F31`, `OPTIONS` `#A61468`).
  - Context menu / hover actions: Add Request, Add Folder, Duplicate, Rename, Export (Postman Collection v2.1 JSON), Delete.
- **Environments View**:
  - `Globals` pinned at top.
  - List of user environments with active checkmark radio toggle.
  - Clicking opens an Environment Editor tab (`Variable`, `Type: default/secret`, `Initial Value`, `Current Value`, enable checkbox).
- **History View**:
  - Chronological list grouped by date (`Today`, `Yesterday`, `Earlier`) with method badge, URL, status code, and timestamp.
  - Click to open in tab; Clear History button.

### 1.4 Main Workbench (Tabbed Request/Response Split Pane)
- **Tab Bar (`height: 36px`)**:
  - Open request / environment tabs with method badge, request name, dirty dot (`●` orange) for unsaved changes, close `×`, and `+` button for new tab.
  - **Environment Quick-Switcher** on the far right of the tab bar (`No Environment` dropdown + Eye icon `Environment Quick Look` popover showing active environment & globals).
- **Request Header & URL Bar**:
  - Breadcrumb (`Collection / Folder / Request Name`) + editable request name + `Save` (`⌘S`) button.
  - Composite URL Bar: Method dropdown (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`) + URL input with `{{variable}}` highlight/tooltip + primary `#FF6C37` `Send` button (`⌘↵`).
- **Request Configuration Tabs**:
  - `Params` (Query Params key-value table — bidirectional live sync with URL query string + Path Variables `:id` auto-detected)
  - `Authorization` (`No Auth`, `Bearer Token`, `Basic Auth`, `API Key` in Header/Query, `Inherit auth from parent`)
  - `Headers` (Key-value table + toggleable auto-generated headers preview like `User-Agent`, `Accept`, `Accept-Encoding`, `Connection`, `Host`, `Content-Length`)
  - `Body` (`none`, `form-data`, `x-www-form-urlencoded`, `raw` with syntax selector `JSON`/`Text`/`JavaScript`/`HTML`/`XML` + `Beautify`, `binary` file picker, `GraphQL` query + variables editor)
  - `Scripts` (`Pre-request` & `Post-response` editor tabs — stored in model now, JS `pm.*` runtime wired in Phase 2)
  - `Settings` (Follow redirects, Max redirects, SSL certificate verification, Request timeout ms, Encode URL automatically)
- **Response Pane (Resizable vertical/horizontal split)**:
  - Empty state: Rocket/satellite illustration + keyboard shortcut hints (`Send Request ⌘↵`, `Save ⌘S`, `New Tab ⌘T`).
  - Loading state: Spinner + `Sending request...` + `Cancel` button.
  - Metadata bar: Status badge (`200 OK` green, `4xx`/`5xx` red, `3xx` yellow), `Time` (`124 ms` with timing breakdown tooltip), `Size` (`1.42 KB` headers + body), `Save Response` / Copy button.
  - Response Tabs:
    - `Body`: `Pretty` (syntax-highlighted JSON/XML/HTML/Text with line numbers, search, wrap toggle), `Raw`, `Preview` (sandboxed HTML iframe / image preview), `Visualize`.
    - `Cookies`: Parsed `Set-Cookie` table (Name, Value, Domain, Path, Expires, HttpOnly, Secure).
    - `Headers`: Response headers table with count badge.
    - `Test Results`: Placeholder/results list for `pm.test()` assertions.

### 1.5 Right Utility Rail (`width: 36px`) & Bottom Status Bar (`height: 26px`)
- **Right Rail**:
  - `Code` (`</>`) — Code snippet generator (cURL, Rust `reqwest`, JavaScript `fetch`, Python `requests`, Go `net/http`).
  - `Cookies` — Quick access to Cookie Manager modal.
- **Bottom Status Bar**:
  - Left: `Console` toggle (opens bottom drawer showing full network request/response logs: URL, method, status, duration, request/response headers & body).
  - Right: `Cookies` manager button, `Layout` toggle (Horizontal/Vertical split), `Theme` toggle, `Offline Local Mode` badge.

### 1.6 Color Palette (Postman Exact Tokens)
| Token | Postman Dark | Postman Light |
|---|---|---|
| Primary Brand (Send / Active) | `#FF6C37` (hover `#E55A2B`) | `#FF6C37` (hover `#E55A2B`) |
| Background Primary | `#212121` | `#FFFFFF` |
| Background Secondary (Sidebar/Rail) | `#262626` | `#F9F9F9` |
| Background Tertiary (Inputs/Tabs) | `#2C2C2C` | `#F2F2F2` |
| Border Default | `#3B3B3B` | `#E6E6E6` |
| Text Primary | `#E6E6E6` | `#212121` |
| Text Secondary | `#A6A6A6` | `#6B6B6B` |
| Method GET | `#6BDD9A` | `#007F31` |
| Method POST | `#FFE47E` | `#AD7A03` |
| Method PUT | `#74AEF6` | `#0053B8` |
| Method PATCH | `#C0A8E1` | `#623497` |
| Method DELETE | `#F79A8E` | `#8E1A10` |

---

## 2. Rebuild Ledger (Phased Implementation)

| ID | Subsystem | Phase | Rust Backend Owner | Frontend Owner | Status |
|---|---|---|---|---|---|
| `L-01` | Local JSON Storage (Collections, Folders, Requests, Environments, Globals, History, Cookies, Mock Servers) | Phase 1 | `src-tauri/src/storage.rs` | `src/store/useAppStore.ts` | Done |
| `L-02` | Variable Interpolation Engine (`{{var}}`, dynamic `{{$guid}}`, `{{$timestamp}}`, `{{$randomInt}}`) | Phase 1 | `src-tauri/src/variables.rs` | `src/components/RequestPane.tsx` | Done |
| `L-03` | HTTP Execution Engine (`reqwest` + custom redirects, TLS toggle, timeout, multipart, form, raw, binary, GraphQL, timing & size stats) | Phase 1 | `src-tauri/src/http_client.rs` | `src/components/RequestPane.tsx`, `ResponsePane.tsx` | Done |
| `L-04` | Cookie Jar & Cookie Manager (domain/path scoped cookies, automatic send & `Set-Cookie` capture) | Phase 1 | `src-tauri/src/cookies.rs` | `src/components/ModalsAndDrawers.tsx` | Done |
| `L-05` | Import / Export (Postman Collection v2.1 JSON, Postman Environment JSON, cURL command parser) | Phase 1 | `src-tauri/src/import_export.rs` | `src/components/ModalsAndDrawers.tsx` | Done |
| `L-06` | Code Snippet Generator (cURL, Rust `reqwest`, JS `fetch`, Python `requests`, Go `net/http`) | Phase 1 | `src-tauri/src/codegen.rs` | `src/components/ModalsAndDrawers.tsx` | Done |
| `L-07` | 1:1 Postman UI Chrome (Header, Rail, Sidebar, TabBar, Request/Response Split, Console Drawer, Quick Look, Settings, Dark/Light Themes) | Phase 1 | `src-tauri/src/lib.rs` | `src/App.tsx`, `src/components/*` | Done |
| `L-08` | JS Scripting Runtime (`pm.test`, `pm.expect`, `pm.environment`, `pm.globals`, `pm.variables`, `pm.response`) | Phase 2 | `src-tauri/src/scripting.rs` (`boa_engine`) | `RequestPane.tsx`, `ResponsePane.tsx` | Done |
| `L-09` | Collection Runner (multi-iteration sequential execution, delay, stop-on-error, summary & JSON export) | Phase 2 | `src-tauri/src/runner.rs` | `src/components/RunnerTab.tsx` | Done |
| `L-10` | Multi-Protocol (WebSocket `tokio-tungstenite`, SSE streaming) | Phase 2 | `src-tauri/src/realtime.rs` | `src/components/RealtimeTab.tsx` | Done |
| `L-11` | Local Mock Server (embedded Axum HTTP server, `:param` & `*` routing, delay, live request log) | Phase 2 | `src-tauri/src/mock_server.rs` (`axum`) | `src/components/MockServerTab.tsx` | Done |

---

## 3. Clean-Room Verification Note
- `craft-anything-cli --clean-room` was invoked against `/Applications/Postman.app` (v12.41.1).
- `native-window-capture` requires macOS Screen Recording permission (`System Settings → Privacy & Security → Screen Recording`) to capture automated screenshots for `web-pixels-compare`. Once enabled, you can run `craft-anything-cli web-pixels-compare` to verify pixel-level visual fidelity against Postman.

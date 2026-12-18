import React, { useMemo, useRef, useState } from "react";
import { Download, Moon, Search, Settings, Sun } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import type { ApiRequest, CollectionItem } from "../types";

interface FlatRequest {
  req: ApiRequest;
  collectionId: string;
  collectionName: string;
}

function flattenRequests(items: CollectionItem[], colId: string, colName: string): FlatRequest[] {
  const out: FlatRequest[] = [];
  for (const it of items) {
    if (it.itemType === "request") {
      out.push({ req: it.request, collectionId: colId, collectionName: colName });
    } else {
      out.push(...flattenRequests(it.items, colId, colName));
    }
  }
  return out;
}

export const TopBar: React.FC<{ searchInputRef: React.RefObject<HTMLInputElement | null> }> = ({
  searchInputRef,
}) => {
  const {
    workspace,
    openRequestInTab,
    openEnvironmentTab,
    setImportModalOpen,
    setSettingsModalOpen,
    updateSettings,
  } = useAppStore();

  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { requests: [] as FlatRequest[], envs: [] as typeof workspace.environments };
    const allReqs = workspace.collections.flatMap((c) =>
      flattenRequests(c.items, c.id, c.name)
    );
    return {
      requests: allReqs
        .filter(
          (r) =>
            r.req.name.toLowerCase().includes(q) ||
            r.req.url.toLowerCase().includes(q) ||
            r.req.method.toLowerCase().includes(q)
        )
        .slice(0, 10),
      envs: workspace.environments
        .filter((e) => e.name.toLowerCase().includes(q))
        .slice(0, 5),
    };
  }, [query, workspace.collections, workspace.environments]);

  const isDark = workspace.settings.theme !== "light";

  return (
    <header className="top-bar">
      <div className="top-bar-left">
        <div className="brand-logo">
          <div className="brand-badge">P</div>
          <span>Postbean</span>
        </div>
        <span className="top-nav-pill active">My Workspace</span>
        <span className="offline-chip" title="Account & Cloud Sync disabled — 100% Local Rust Engine">
          Local Offline
        </span>
      </div>

      <div className="top-search-wrap" ref={wrapRef}>
        <div className="top-search-box">
          <Search size={13} />
          <input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 180)}
            placeholder="Search Postbean"
          />
          <span className="kbd-hint">⌘K</span>
        </div>
        {focused && query.trim().length > 0 && (
          <div className="search-dropdown">
            {results.requests.length === 0 && results.envs.length === 0 ? (
              <div style={{ padding: "10px", color: "var(--text-muted)" }}>
                No matching requests or environments
              </div>
            ) : (
              <>
                {results.requests.map((item) => (
                  <button
                    key={item.req.id}
                    className="search-result-row"
                    onMouseDown={() => {
                      openRequestInTab(item.req, item.collectionId);
                      setQuery("");
                    }}
                  >
                    <span className={`method-badge method-${item.req.method}`}>
                      {item.req.method}
                    </span>
                    <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.req.name}
                    </span>
                    <span style={{ color: "var(--text-muted)", fontSize: 11 }}>
                      {item.collectionName}
                    </span>
                  </button>
                ))}
                {results.envs.map((env) => (
                  <button
                    key={env.id}
                    className="search-result-row"
                    onMouseDown={() => {
                      openEnvironmentTab(env.id);
                      setQuery("");
                    }}
                  >
                    <span style={{ color: "var(--brand)", fontWeight: 700, fontSize: 10, minWidth: 36 }}>
                      ENV
                    </span>
                    <span>{env.name}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      <div className="top-bar-right">
        <button className="btn" onClick={() => setImportModalOpen(true)} title="Import Collection, Environment, or cURL">
          <Download size={13} />
          <span>Import</span>
        </button>
        <button
          className="btn-icon"
          onClick={() => updateSettings({ theme: isDark ? "light" : "dark" })}
          title={isDark ? "Switch to Light Theme" : "Switch to Dark Theme"}
        >
          {isDark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button
          className="btn"
          onClick={() => setSettingsModalOpen(true)}
          title="Settings (⌘,)"
        >
          <Settings size={13} />
          <span>Settings</span>
        </button>
      </div>
    </header>
  );
};

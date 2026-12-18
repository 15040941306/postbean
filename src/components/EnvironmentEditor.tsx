import React from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { type EnvVariable, uid } from "../types";

export const EnvironmentEditor: React.FC<{ environmentId?: string }> = ({
  environmentId,
}) => {
  const { workspace, updateEnvironment, updateGlobals, showToast } = useAppStore();

  const isGlobals = !environmentId;
  const env = environmentId
    ? workspace.environments.find((e) => e.id === environmentId)
    : null;

  if (!isGlobals && !env) {
    return <div className="empty-state">Environment not found.</div>;
  }

  const vars: EnvVariable[] = isGlobals ? workspace.globals : env!.variables;

  const displayVars: EnvVariable[] =
    vars.length === 0 || vars[vars.length - 1].key !== "" || vars[vars.length - 1].currentValue !== ""
      ? [
          ...vars,
          {
            id: uid(),
            key: "",
            initialValue: "",
            currentValue: "",
            varType: "default",
            enabled: true,
          },
        ]
      : vars;

  const commitVars = (next: EnvVariable[]) => {
    const cleaned = next.filter(
      (v, i) =>
        i < next.length - 1 ||
        v.key !== "" ||
        v.initialValue !== "" ||
        v.currentValue !== ""
    );
    if (isGlobals) {
      updateGlobals(cleaned);
    } else if (environmentId) {
      updateEnvironment(environmentId, (e) => ({ ...e, variables: cleaned }));
    }
  };

  const updateRow = (idx: number, patch: Partial<EnvVariable>) => {
    const next = displayVars.map((v, i) => (i === idx ? { ...v, ...patch } : v));
    commitVars(next);
  };

  const deleteRow = (idx: number) => {
    const next = displayVars.filter((_, i) => i !== idx);
    commitVars(next);
  };

  const resetAll = () => {
    const reset = vars.map((v) => ({ ...v, currentValue: v.initialValue }));
    if (isGlobals) updateGlobals(reset);
    else if (environmentId) updateEnvironment(environmentId, (e) => ({ ...e, variables: reset }));
    showToast("Reset current values to initial values");
  };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: 16, overflow: "auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
        }}
      >
        {isGlobals ? (
          <h2 style={{ fontSize: 16 }}>Globals</h2>
        ) : (
          <input
            className="req-name-input"
            style={{ fontSize: 16 }}
            value={env!.name}
            onChange={(e) =>
              updateEnvironment(env!.id, (curr) => ({ ...curr, name: e.target.value }))
            }
          />
        )}
        <button className="btn" onClick={resetAll}>
          <RotateCcw size={13} />
          <span>Reset All</span>
        </button>
      </div>

      <table className="kv-table">
        <thead>
          <tr>
            <th className="kv-check-cell" />
            <th style={{ width: "26%" }}>Variable</th>
            <th style={{ width: 96 }}>Type</th>
            <th style={{ width: "28%" }}>Initial Value</th>
            <th>Current Value</th>
            <th className="kv-del-cell" />
          </tr>
        </thead>
        <tbody>
          {displayVars.map((v, idx) => {
            const isPlaceholder =
              idx === displayVars.length - 1 &&
              v.key === "" &&
              v.initialValue === "" &&
              v.currentValue === "";
            return (
              <tr key={v.id} style={{ opacity: v.enabled ? 1 : 0.5 }}>
                <td className="kv-check-cell">
                  {!isPlaceholder && (
                    <input
                      type="checkbox"
                      checked={v.enabled}
                      onChange={(e) => updateRow(idx, { enabled: e.target.checked })}
                    />
                  )}
                </td>
                <td>
                  <input
                    type="text"
                    value={v.key}
                    placeholder="Add new variable"
                    onChange={(e) => updateRow(idx, { key: e.target.value })}
                  />
                </td>
                <td>
                  <select
                    value={v.varType}
                    onChange={(e) =>
                      updateRow(idx, { varType: e.target.value as "default" | "secret" })
                    }
                  >
                    <option value="default">default</option>
                    <option value="secret">secret</option>
                  </select>
                </td>
                <td>
                  <input
                    type={v.varType === "secret" ? "password" : "text"}
                    value={v.initialValue}
                    placeholder="Initial value"
                    onChange={(e) =>
                      updateRow(idx, {
                        initialValue: e.target.value,
                        currentValue: v.currentValue === "" ? e.target.value : v.currentValue,
                      })
                    }
                  />
                </td>
                <td>
                  <input
                    type={v.varType === "secret" ? "password" : "text"}
                    value={v.currentValue}
                    placeholder="Current value"
                    onChange={(e) => updateRow(idx, { currentValue: e.target.value })}
                  />
                </td>
                <td className="kv-del-cell">
                  {!isPlaceholder && (
                    <button className="btn-icon" onClick={() => deleteRow(idx)}>
                      <Trash2 size={12} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

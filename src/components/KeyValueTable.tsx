import React from "react";
import { Trash2 } from "lucide-react";
import { type KeyValue, uid } from "../types";

interface Props {
  rows: KeyValue[];
  onChange: (next: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  allowFileType?: boolean;
}

export const KeyValueTable: React.FC<Props> = ({
  rows,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
  allowFileType = false,
}) => {
  const ensureTrailingEmpty = (list: KeyValue[]): KeyValue[] => {
    if (
      list.length === 0 ||
      list[list.length - 1].key !== "" ||
      list[list.length - 1].value !== ""
    ) {
      return [
        ...list,
        {
          id: uid(),
          key: "",
          value: "",
          description: "",
          enabled: true,
          fieldType: "text",
        },
      ];
    }
    return list;
  };

  const displayRows = ensureTrailingEmpty(rows);

  const updateRow = (index: number, patch: Partial<KeyValue>) => {
    const next = displayRows.map((row, idx) =>
      idx === index ? { ...row, ...patch } : row
    );
    // Trim trailing empty rows beyond one
    const cleaned = next.filter(
      (r, idx) => idx < next.length - 1 || r.key !== "" || r.value !== "" || r.description !== ""
    );
    onChange(cleaned);
  };

  const deleteRow = (index: number) => {
    const next = displayRows.filter((_, idx) => idx !== index);
    const cleaned = next.filter((r) => r.key !== "" || r.value !== "" || r.description !== "");
    onChange(cleaned);
  };

  return (
    <table className="kv-table">
      <thead>
        <tr>
          <th className="kv-check-cell" />
          <th style={{ width: "28%" }}>Key</th>
          {allowFileType && <th style={{ width: 84 }}>Type</th>}
          <th style={{ width: "36%" }}>Value</th>
          <th>Description</th>
          <th className="kv-del-cell" />
        </tr>
      </thead>
      <tbody>
        {displayRows.map((row, idx) => {
          const isPlaceholder =
            idx === displayRows.length - 1 && row.key === "" && row.value === "";
          return (
            <tr key={row.id} style={{ opacity: row.enabled ? 1 : 0.5 }}>
              <td className="kv-check-cell">
                {!isPlaceholder && (
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) => updateRow(idx, { enabled: e.target.checked })}
                  />
                )}
              </td>
              <td>
                <input
                  type="text"
                  value={row.key}
                  placeholder={keyPlaceholder}
                  onChange={(e) => updateRow(idx, { key: e.target.value })}
                />
              </td>
              {allowFileType && (
                <td>
                  <select
                    value={row.fieldType || "text"}
                    onChange={(e) => updateRow(idx, { fieldType: e.target.value })}
                  >
                    <option value="text">Text</option>
                    <option value="file">File</option>
                  </select>
                </td>
              )}
              <td>
                <input
                  type="text"
                  value={row.value}
                  placeholder={
                    allowFileType && row.fieldType === "file"
                      ? "/absolute/path/to/file"
                      : valuePlaceholder
                  }
                  onChange={(e) => updateRow(idx, { value: e.target.value })}
                />
              </td>
              <td>
                <input
                  type="text"
                  value={row.description}
                  placeholder="Description"
                  onChange={(e) => updateRow(idx, { description: e.target.value })}
                />
              </td>
              <td className="kv-del-cell">
                {!isPlaceholder && (
                  <button
                    className="btn-icon"
                    title="Remove row"
                    onClick={() => deleteRow(idx)}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

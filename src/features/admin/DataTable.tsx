"use client";

import { useState } from "react";
import { Search } from "lucide-react";

interface Column<T> {
  key: string;
  label: string;
  width?: string;
  minWidth?: string;
  /** Keep this column on a single line (chips, actions) */
  nowrap?: boolean;
  render?: (item: T, index: number) => React.ReactNode;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  searchable?: boolean;
  searchPlaceholder?: string;
  onSearch?: (value: string) => void;
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => void;
  emptyMessage?: string;
  /** Optional controls rendered at the toolbar's right side (tabs, buttons) */
  actions?: React.ReactNode;
}

export function DataTable<T extends { id: string }>({
  data,
  columns,
  searchable = true,
  searchPlaceholder = "Search...",
  onSearch,
  onEdit,
  onDelete,
  emptyMessage = "No data available",
  actions,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");

  const handleSearch = (value: string) => {
    setSearch(value);
    onSearch?.(value);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        background: "#FFFFFF",
        borderRadius: "14px",
        border: "1px solid #EAEBF1",
        boxShadow: "0 1px 3px rgba(15, 20, 40, 0.05)",
        overflow: "hidden",
        height: "100%",
      }}
    >
      {searchable && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "14px 16px",
            borderBottom: "1px solid #EAEBF1",
          }}
        >
          <div style={{ position: "relative", width: "280px", maxWidth: "100%" }}>
            <Search
              style={{
                position: "absolute",
                left: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                width: "15px",
                height: "15px",
                color: "#9BA0B2",
                pointerEvents: "none",
              }}
            />
            <input
              type="text"
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
              style={{
                width: "100%",
                height: "34px",
                paddingLeft: "34px",
                paddingRight: "12px",
                borderRadius: "9px",
                border: "1px solid #E5E7EF",
                background: "#FAFBFD",
                fontSize: "13px",
                outline: "none",
                transition: "border-color 0.2s, box-shadow 0.2s, background 0.2s",
              }}
              onFocus={(e) => {
                e.target.style.borderColor = "#2563EB";
                e.target.style.background = "#FFFFFF";
                e.target.style.boxShadow = "0 0 0 3px rgba(37, 99, 235, 0.12)";
              }}
              onBlur={(e) => {
                e.target.style.borderColor = "#E5E7EF";
                e.target.style.background = "#FAFBFD";
                e.target.style.boxShadow = "none";
              }}
            />
          </div>
          {actions && <div style={{ flexShrink: 0 }}>{actions}</div>}
        </div>
      )}

      <div
        className="dt-scroll"
        style={{
          flex: 1,
          overflowY: "auto",
          overflowX: "auto",
          // Bounded to the viewport: short datasets render exactly as tall as
          // their rows (no scrollbar), long datasets scroll INSIDE the card
          // with the sticky header visible. Scroll only follows data volume.
          maxHeight: "calc(100vh - 214px)",
        }}
      >
        <style>{`
          .dt-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
          .dt-scroll::-webkit-scrollbar-track { background: transparent; }
          .dt-scroll::-webkit-scrollbar-thumb {
            background: rgba(20, 24, 40, 0.12);
            border-radius: 8px;
            border: 2px solid #FFFFFF;
          }
          .dt-scroll::-webkit-scrollbar-thumb:hover { background: rgba(20, 24, 40, 0.22); }
          .dt-table tbody tr { transition: background 0.15s ease; }
          .dt-table tbody tr:hover { background: #F8F7FE; }
        `}</style>
        <table
          className="dt-table"
          style={{ width: "100%", tableLayout: "auto", borderCollapse: "separate", borderSpacing: 0, margin: 0 }}
        >
          <thead
            style={{
              position: "sticky", top: 0, zIndex: 10,
              background: "rgba(250, 251, 253, 0.88)",
              backdropFilter: "blur(8px)",
            }}
          >
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={{
                    padding: "12px 11px",
                    textAlign: "left",
                    fontSize: "10.5px",
                    fontWeight: 650,
                    color: "#8A8FA3",
                    textTransform: "uppercase",
                    letterSpacing: "0.07em",
                    borderBottom: "1px solid #E4E6EE",
                    whiteSpace: "nowrap",
                    width: col.width,
                    minWidth: col.minWidth,
                  }}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  style={{
                    textAlign: "center",
                    padding: "48px 16px",
                    color: "#A0A4B6",
                    fontSize: "13px",
                  }}
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((item, index) => (
                <tr
                  key={item.id}
                  style={{
                    borderBottom: index === data.length - 1 ? "none" : "1px solid #F1F2F6",
                  }}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      style={{
                        padding: "12px 11px",
                        fontSize: "13.5px",
                        color: "#3D4354",
                        verticalAlign: "middle",
                        // Cells wrap instead of forcing a 80px min-width per
                        // column: nowrap + min-widths made tables demand a
                        // horizontal scrollbar even with 2 rows.
                        whiteSpace: col.nowrap ? "nowrap" : "normal",
                        wordBreak: "break-word",
                        minWidth: col.minWidth,
                        width: col.width,
                      }}
                    >
                      {col.render
                        ? col.render(item, index)
                        : (item as Record<string, unknown>)[col.key] as React.ReactNode}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
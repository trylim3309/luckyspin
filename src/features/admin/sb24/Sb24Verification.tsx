"use client";

// Verification Results (លទ្ធផលផ្ទៀងផ្ទាត់) — bottom section of the SB24 Daily
// Reports page. Two independent panels: USD ($) left (blue theme), KHR (៛)
// right (green theme) — stacked on mobile.
//
// Formulas (confirmed, integer math: USD cents / KHR whole riel):
//   លុយដើម ដកលុយចុង        = លុយម៉ាស៉ីនបើក − លុយម៉ាស៉ីនបិទ
//   លុយម៉ាស៉ីន ចំនេញខាត សរុប  = លុយម៉ាស៉ីន ចំនេញខាត − លុយបញ្ចូល/លុយដក
//   ផ្ទៀងផ្ទាត់             = សរុប − លុយរបាយការណ៍
// Statuses: ត្រឹមត្រូវ (=0) · មិនត្រូវគ្នា (≠0, signed) · រង់ចាំផ្ទៀងផ្ទាត់ (missing)
// · មិនអាចទាញយករបាយការណ៍ (report failed).
//
// លុយម៉ាស៉ីនបើក / លុយម៉ាស៉ីនបិទ are MANUAL ONLY — never auto-filled from the
// API. Manual inputs + authoritative results persist per (team, agent, range)
// with debounced autosave, restore after refresh/login, and an audit trail.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import type { LedgerResponse } from "./Sb24DailyReportsPage";

// integer units: USD cents, KHR riel
const toUsd = (s: string): number | null => {
  const v = Number(s.replace(/[,\s$៛]/g, ""));
  return Number.isFinite(v) ? Math.round(v * 100) : null;
};
const toKhr = (s: string): number | null => {
  const v = Number(s.replace(/[,\s$៛]/g, ""));
  return Number.isFinite(v) ? Math.round(v) : null;
};
const fromUsd = (cents: number | null): string => (cents == null ? "" : String(cents / 100));
const fromKhr = (riel: number | null): string => (riel == null ? "" : String(riel));

const fmtUsd = (cents: number | null): string =>
  cents == null ? "" : `$${Math.abs(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtKhr = (riel: number | null): string =>
  riel == null ? "" : `${Math.abs(riel).toLocaleString()}៛`;
/** Signed: + / − (U+2212) on nonzero; plain zero. */
const signedUsd = (cents: number | null): string =>
  cents == null ? "" : cents === 0 ? "$0.00" : `${cents > 0 ? "+" : "−"}$${Math.abs(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signedKhr = (riel: number | null): string =>
  riel == null ? "" : riel === 0 ? "0៛" : `${riel > 0 ? "+" : "−"}${Math.abs(riel).toLocaleString()}៛`;

// per-currency pure client preview (backend recomputes, never trusts these)
function computePreview(input: {
  systemOpening: number | null; systemClosing: number | null;
  adjustment: number | null; reportAmount: number | null; reportAvailable: boolean;
}) {
  const hasPair = input.systemOpening != null && input.systemClosing != null;
  const systemDiff = hasPair ? input.systemOpening! - input.systemClosing! : null;
  const calculated = hasPair && input.adjustment != null ? systemDiff! - input.adjustment : null;
  const diff = calculated != null && input.reportAvailable && input.reportAmount != null
    ? calculated - input.reportAmount
    : null;
  const status = diff == null ? "PENDING" : diff === 0 ? "MATCHED" : "MISMATCH";
  return { systemDiff, calculated, diff, status };
}

interface SavedVerification {
  systemOpeningUsd: number | null;
  systemOpeningKhr: number | null;
  systemClosingUsd: number | null;
  systemClosingKhr: number | null;
  adjustmentUsd: number | null;
  adjustmentKhr: number | null;
  updatedAt: string;
  audits: { id: string; adminName: string | null; changed: string | null; createdAt: string }[];
}

export interface VerificationExportRow {
  label: string;
  usd: string;
  khr: string;
  kind: "value" | "input" | "final" | "result";
  statusLabel?: string;
}

export function Sb24VerificationSection(props: { report: LedgerResponse | null; onExpose?: (rows: VerificationExportRow[]) => void }) {
  const { report, onExpose } = props;

  const team = report?.team ?? "";
  const agent = report?.agentUsername ?? "";
  const reportKey = useMemo(
    () => (report ? `${report.team}:${report.agentUsername}:${rangeSignature(report)}` : ""),
    [report]
  );

  // manual inputs (display strings: USD decimal, KHR whole)
  const [openUsd, setOpenUsd] = useState("");
  const [closeUsd, setCloseUsd] = useState("");
  const [adjUsd, setAdjUsd] = useState("");
  const [openKhr, setOpenKhr] = useState("");
  const [closeKhr, setCloseKhr] = useState("");
  const [adjKhr, setAdjKhr] = useState("");
  const [saved, setSaved] = useState<SavedVerification | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState("");
  const [showAudit, setShowAudit] = useState(false);
  const loadedKey = useRef<string | null>(null);
  const hydrated = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // restore the saved record whenever the verification context changes
  useEffect(() => {
    if (!team || !agent || !reportKey || loadedKey.current === reportKey) return;
    loadedKey.current = reportKey;
    hydrated.current = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/admin/sb24/verification?team=${team}&agent=${agent}&key=${encodeURIComponent(reportKey)}`,
          { credentials: "include" }
        );
        const data = await res.json();
        if (data?.saved) {
          const s = data.saved as SavedVerification;
          setSaved(s);
          setOpenUsd(fromUsd(s.systemOpeningUsd));
          setCloseUsd(fromUsd(s.systemClosingUsd));
          setAdjUsd(fromUsd(s.adjustmentUsd));
          setOpenKhr(fromKhr(s.systemOpeningKhr));
          setCloseKhr(fromKhr(s.systemClosingKhr));
          setAdjKhr(fromKhr(s.adjustmentKhr));
        } else {
          setSaved(null);
        }
      } catch {
        // offline: inputs preserved, save retried on next change
      } finally {
        hydrated.current = true;
      }
    })();
  }, [reportKey, team, agent]);

  const enqueueSave = useCallback((payload: {
    systemOpeningUsd: number | null; systemClosingUsd: number | null; adjustmentUsd: number | null;
    systemOpeningKhr: number | null; systemClosingKhr: number | null; adjustmentKhr: number | null;
  }) => {
    if (!team || !agent || !reportKey || !report) return;
    if (!hydrated.current) return; // never save before the DB restore completes
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveState("saving");
    const body = {
      team, agentUsername: agent, reportKey,
      rangeStart: report.rangeUsed.start, rangeEnd: report.rangeUsed.end,
      ...payload,
      reportAmountUsd: report.totals?.net.USD != null ? Math.round(report.totals.net.USD * 100) : null,
      reportAmountKhr: report.totals?.net.KHR != null ? Math.round(report.totals.net.KHR) : null,
      reportAvailable: report.state !== "EMPTY",
    };
    saveTimer.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/admin/sb24/verification", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (res.ok && data?.saved) {
          setSaved(data.saved);
          setSaveState("saved");
          setTimeout(() => setSaveState("idle"), 1800);
        } else {
          setSaveState("error");
          setSaveError(data?.error || "Save failed");
        }
      } catch {
        setSaveState("error");
        setSaveError("Connection problem — inputs kept, retry on next change");
      }
    }, 800);
     
  }, [team, agent, reportKey, report]);

  // immediate previews (integer math on parsed cents/riel)
  const usd = computePreview({
    systemOpening: openUsd.trim() ? toUsd(openUsd) : null,
    systemClosing: closeUsd.trim() ? toUsd(closeUsd) : null,
    adjustment: adjUsd.trim() ? toUsd(adjUsd) : null,
    reportAmount: report?.totals?.net.USD != null ? Math.round(report.totals.net.USD * 100) : null,
    reportAvailable: !!report && report.state !== "EMPTY",
  });
  const khr = computePreview({
    systemOpening: openKhr.trim() ? toKhr(openKhr) : null,
    systemClosing: closeKhr.trim() ? toKhr(closeKhr) : null,
    adjustment: adjKhr.trim() ? toKhr(adjKhr) : null,
    reportAmount: report?.totals?.net.KHR != null ? Math.round(report.totals.net.KHR) : null,
    reportAvailable: !!report && report.state !== "EMPTY",
  });

  const statusLabel = (s: string, available: boolean): { label: string; cls: string } => {
    if (!available) return { label: "មិនអាចទាញយករបាយការណ៍", cls: "text-[#6B7280]" };
    if (s === "PENDING") return { label: "រង់ចាំផ្ទៀងផ្ទាត់", cls: "text-[#9CA3AF]" };
    return s === "MATCHED" ? { label: "ត្រឹមត្រូវ", cls: "text-[#1E7B34] font-bold" } : { label: "មិនត្រូវគ្នា", cls: "text-[#C00000] font-bold" };
  };

  const usdStatus = statusLabel(usd.status, !!report && report.state !== "EMPTY");
  const khrStatus = statusLabel(khr.status, !!report && report.state !== "EMPTY");

  // Export/print snapshot: the 7 verification rows as they currently read.
  const exportRows = useMemo<VerificationExportRow[]>(() => [
    { label: "លុយម៉ាស៉ីនបើក", usd: openUsd ? fmtUsd(toUsd(openUsd)) : "", khr: openKhr ? fmtKhr(toKhr(openKhr)) : "", kind: "input" },
    { label: "លុយម៉ាស៉ីនបិទ", usd: closeUsd ? fmtUsd(toUsd(closeUsd)) : "", khr: closeKhr ? fmtKhr(toKhr(closeKhr)) : "", kind: "input" },
    { label: "លុយម៉ាស៉ីន ចំនេញខាត", usd: fmtUsd(usd.systemDiff), khr: fmtKhr(khr.systemDiff), kind: "value" },
    { label: "លុប្រូម៉ូសិន / លុយទឹក", usd: adjUsd ? fmtUsd(toUsd(adjUsd)) : "", khr: adjKhr ? fmtKhr(toKhr(adjKhr)) : "", kind: "input" },
    { label: "លុយរបាយការណ៍", usd: fmtUsd(report?.totals?.net.USD != null ? Math.round(report.totals.net.USD * 100) : null), khr: fmtKhr(report?.totals?.net.KHR != null ? Math.round(report.totals.net.KHR) : null), kind: "value" },
    { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", usd: fmtUsd(usd.calculated), khr: fmtKhr(khr.calculated), kind: "final" },
    { label: "ផ្ទៀងផ្ទាត់", usd: signedUsd(usd.diff), khr: signedKhr(khr.diff), kind: "result", statusLabel: `${usdStatus.label} / ${khrStatus.label}` },
  ], [openUsd, closeUsd, adjUsd, openKhr, closeKhr, adjKhr, usd, khr, report, usdStatus, khrStatus]);

  useEffect(() => {
    onExpose?.(exportRows);
  }, [exportRows, onExpose]);

  return (
    <div>
      <div className="bg-white rounded-lg border overflow-hidden" style={{ borderColor: "#9DA6B5" }}>
        <div className="px-3 py-1.5 font-bold text-[13px]" style={{ background: "#F1F3F7", borderBottom: "1px solid #9DA6B5" }}>
          លទ្ធផលផ្ទៀងផ្ទាត់
          <span className="float-right text-[10.5px] font-normal text-[#9CA3AF] inline-flex items-center gap-1">
            {saveState === "saving" && <><Loader2 className="w-3 h-3 animate-spin" /> កំពុងរក្សាទុក…</>}
            {saveState === "saved" && "✓ បានរក្សាទុក"}
            {saveState === "error" && <span className="text-[#C00000]">{saveError}</span>}
            {saved && saveState !== "saving" && saveState !== "error" && saveState !== "saved" &&
              `បានរក្សាទុក ${new Date(saved.updatedAt).toLocaleString()}`}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x" style={{ ["--tw-divide-opacity" as string]: "1", borderColor: "#D9D9D9" }}>
          {/* ---------------- USD ($) — left, blue theme ---------------- */}
          <VerificationPanel
            theme="usd"
            unit="$"
            rows={[
              { label: "លុយម៉ាស៉ីនបើក", type: "input", value: openUsd, onInput: (v) => { setOpenUsd(v); enqueueSave({ systemOpeningUsd: v.trim() ? toUsd(v) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, adjustmentUsd: adjUsd.trim() ? toUsd(adjUsd) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null, adjustmentKhr: adjKhr.trim() ? toKhr(adjKhr) : null }); } },
              { label: "លុយម៉ាស៉ីនបិទ", type: "input", value: closeUsd, onInput: (v) => { setCloseUsd(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: v.trim() ? toUsd(v) : null, adjustmentUsd: adjUsd.trim() ? toUsd(adjUsd) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null, adjustmentKhr: adjKhr.trim() ? toKhr(adjKhr) : null }); } },
              { label: "លុយម៉ាស៉ីន ចំនេញខាត", type: "autoLightBlue", value: fmtUsd(usd.systemDiff) },
              { label: "លុប្រូម៉ូសិន / លុយទឹក", type: "input", value: adjUsd, onInput: (v) => { setAdjUsd(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, adjustmentUsd: v.trim() ? toUsd(v) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null, adjustmentKhr: adjKhr.trim() ? toKhr(adjKhr) : null }); } },
              { label: "លុយរបាយការណ៍", type: "report", value: fmtUsd(report?.totals?.net.USD != null ? Math.round(report.totals.net.USD * 100) : null) },
              { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", type: "autoFinalDarkGreen", value: fmtUsd(usd.calculated) },
              { label: "ផ្ទៀងផ្ទាត់", type: "result", value: signedUsd(usd.diff), status: usdStatus },
            ]}
          />
          {/* ---------------- KHR (៛) — right, green theme ---------------- */}
          <VerificationPanel
            theme="khr"
            unit="៛"
            rows={[
              { label: "លុយម៉ាស៉ីនបើក", type: "input", value: openKhr, onInput: (v) => { setOpenKhr(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, adjustmentUsd: adjUsd.trim() ? toUsd(adjUsd) : null, systemOpeningKhr: v.trim() ? toKhr(v) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null, adjustmentKhr: adjKhr.trim() ? toKhr(adjKhr) : null }); } },
              { label: "លុយម៉ាស៉ីនបិទ", type: "input", value: closeKhr, onInput: (v) => { setCloseKhr(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, adjustmentUsd: adjUsd.trim() ? toUsd(adjUsd) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: v.trim() ? toKhr(v) : null, adjustmentKhr: adjKhr.trim() ? toKhr(adjKhr) : null }); } },
              { label: "លុយម៉ាស៉ីន ចំនេញខាត", type: "autoLightBlue", value: fmtKhr(khr.systemDiff) },
              { label: "លុប្រូម៉ូសិន / លុយទឹក", type: "input", value: adjKhr, onInput: (v) => { setAdjKhr(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, adjustmentUsd: adjUsd.trim() ? toUsd(adjUsd) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null, adjustmentKhr: v.trim() ? toKhr(v) : null }); } },
              { label: "លុយរបាយការណ៍", type: "report", value: fmtKhr(report?.totals?.net.KHR != null ? Math.round(report.totals.net.KHR) : null) },
              { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", type: "autoFinalDarkGreen", value: fmtKhr(khr.calculated) },
              { label: "ផ្ទៀងផ្ទាត់", type: "result", value: signedKhr(khr.diff), status: khrStatus },
            ]}
          />
        </div>
      </div>

      {/* audit history */}
      <div className="mt-1">
        <button onClick={() => setShowAudit((v) => !v)} className="text-[11.5px] text-[#1D4ED8] hover:underline">
          ប្រវត្តិនៃកាផ្លាស់ប្តូរ{saved?.audits?.length ? ` (${saved.audits.length})` : ""}
        </button>
        {showAudit && saved?.audits?.length ? (
          <div className="mt-0.5 max-h-40 overflow-y-auto">
            {saved.audits.map((a) => (
              <div key={a.id} className="text-[11px] text-[#6B7280] py-0.5 border-b border-[#F1F3F7]">
                {new Date(a.createdAt).toLocaleString()} · {a.adminName || "—"} · {a.changed}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface PanelRow {
  label: string;
  type: "input" | "autoLightBlue" | "report" | "autoFinalDarkGreen" | "result";
  value: string;
  onInput?: (v: string) => void;
  status?: { label: string; cls: string };
}

const THEMES = {
  usd: { headerBg: "#DDEBF7", headerText: "#1F3864", rowBg: "rgba(221,235,247,0.25)" },
  khr: { headerBg: "#E2EFDA", headerText: "#375623", rowBg: "rgba(226,239,218,0.25)" },
} as const;

function VerificationPanel(props: { theme: "usd" | "khr"; unit: string; rows: PanelRow[] }) {
  const theme = THEMES[props.theme];
  const rowStyle = (type: PanelRow["type"]): React.CSSProperties => {
    switch (type) {
      case "input": return { background: "#FFFFFF" };
      case "autoLightBlue": return { background: "#DDEBF7" };
      case "report": return { background: "#EAEDEF" };
      case "autoFinalDarkGreen": return { background: "#375623", color: "#FFFFFF" };
      case "result": return { background: type ? "#DDEBF7" : "#fff" };
    }
  };
  void rowStyle;

  return (
    <table className="w-full text-[12px]" style={{ borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <th colSpan={2} className="text-left px-2.5 py-1.5 font-bold" style={{ background: theme.headerBg, color: theme.headerText, borderBottom: "1px solid #9DA6B5" }}>
            {props.theme === "usd" ? "USD ($)" : "KHR (៛)"}
          </th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <tr key={row.label}>
            <td className="font-semibold px-2.5 py-1" style={{ width: "42%", border: "1px solid #E1E4EA" }}>{row.label}</td>
            {row.type === "input" ? (
              <td className="py-0.5 px-1.5" style={{ border: "1px solid #E1E4EA", width: "58%" }}>
                <Input
                  value={row.value}
                  onChange={(e) => row.onInput?.(e.target.value)}
                  className="text-right text-[12.5px] bg-white w-full"
                  inputMode={props.theme === "usd" ? "decimal" : "numeric"}
                  placeholder={props.theme === "usd" ? "0.00" : "0"}
                />
              </td>
            ) : row.type === "result" ? (
              <td className="text-right px-2.5 py-1 tabular-nums font-bold" style={{ border: "1px solid #E1E4EA" }}>
                <span className={row.status?.cls}>{row.status?.label}</span>
                <span className={`ml-1.5 inline-block ${row.status?.cls ?? ""}`}>{row.value === "" ? "—" : row.value}</span>
              </td>
            ) : row.type === "autoFinalDarkGreen" ? (
              <td className="text-right px-2.5 py-1 tabular-nums font-bold" style={{ background: "#375623", color: "#FFFFFF", border: "1px solid #9DA6B5" }}>
                {(row.value || "—")}
              </td>
            ) : (
              <td
                className="text-right px-2.5 py-1 tabular-nums"
                style={{
                  border: "1px solid #E1E4EA",
                  background: row.type === "autoLightBlue" ? "#DDEBF7" : "#EAEDEF", // calculated rows light blue; report field gray
                }}
              >
                {row.value || "—"}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function rangeSignature(r: LedgerResponse): string {
  const ru = r.rangeUsed;
  return `${ru.start}${ru.startTime ? "T" + ru.startTime : ""}..${ru.end}${ru.endTime ? "T" + ru.endTime : ""}`;
}

export default Sb24VerificationSection;

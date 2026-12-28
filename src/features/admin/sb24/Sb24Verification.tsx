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
/** Accounting-style: negatives in parentheses, e.g. (35,488)៛. */
const acctKhr = (riel: number | null): string =>
  riel == null ? "" : riel === 0 ? "0៛" : riel > 0
    ? `${Math.round(riel).toLocaleString()}៛`
    : `(${Math.abs(Math.round(riel)).toLocaleString()})៛`;

// per-currency pure client preview (backend recomputes, never trusts these).
// Theលុប្រូម៉ូសិន/លុយទឹក adjustment input was removed (2026-12-28) — the
// calculated total now equals the machine diff directly.
function computePreview(input: {
  systemOpening: number | null; systemClosing: number | null;
  reportAmount: number | null; reportAvailable: boolean;
}) {
  const hasPair = input.systemOpening != null && input.systemClosing != null;
  const systemDiff = hasPair ? input.systemOpening! - input.systemClosing! : null;
  const calculated = systemDiff;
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
  bankAmountUsd: number | null;
  bankAmountKhr: number | null;
  bankExtraKhr: number | null;
  settleType: string | null;
  settleUsd: number | null;
  settleKhr: number | null;
  updatedAt: string;
  audits: { id: string; adminName: string | null; changed: string | null; createdAt: string }[];
}

export interface VerificationPanelExportRow {
  label: string;
  value: string;
  kind: "value" | "input" | "final" | "result";
  statusLabel?: string;
}

/** Two-panel export snapshot mirroring the on-screen layout. */
export interface VerificationExport {
  usd: VerificationPanelExportRow[];
  khr: VerificationPanelExportRow[];
  /** Bank Balance section: ចំនួន USD/KHR, Extra Balance. */
  bank: VerificationPanelExportRow[];
  /** Settlement: ចាញ់ / ឈ្នះ selection (blank when unselected) + amounts. */
  settle: VerificationPanelExportRow[];
  /** Separate final-verification section: លុយចំណេញ ខាត សរុប. */
  final: VerificationPanelExportRow[];
  /** Last saved timestamp of the verification record, when available. */
  savedAt?: string | null;
}

export function Sb24VerificationSection(props: { report: LedgerResponse | null; onExpose?: (snap: VerificationExport) => void }) {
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
  const [openKhr, setOpenKhr] = useState("");
  const [closeKhr, setCloseKhr] = useState("");
  // Bank Balance (right card) + Settlement
  const [bankUsd, setBankUsd] = useState("");
  const [bankKhr, setBankKhr] = useState("");
  const [bankExtra, setBankExtra] = useState("");
  const [settleType, setSettleType] = useState<"" | "WIN" | "LOSE">("");
  const [settleUsdAmt, setSettleUsdAmt] = useState("");
  const [settleKhrAmt, setSettleKhrAmt] = useState("");
  // Persist payload: keeps the latest typed value of EVERY field across
  // interleaved edits (handlers pass only their own, freshest fields).
  const payloadRef = useRef<Record<string, number | string | null>>({});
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
          setOpenKhr(fromKhr(s.systemOpeningKhr));
          setCloseKhr(fromKhr(s.systemClosingKhr));
          setBankUsd(fromUsd(s.bankAmountUsd));
          setBankKhr(fromKhr(s.bankAmountKhr));
          setBankExtra(fromKhr(s.bankExtraKhr));
          setSettleType((s.settleType as "" | "WIN" | "LOSE" | null) ?? "");
          setSettleUsdAmt(fromUsd(s.settleUsd));
          setSettleKhrAmt(fromKhr(s.settleKhr));
          payloadRef.current = {};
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

  const enqueueSave = useCallback((payload: Partial<{
    systemOpeningUsd: number | null; systemClosingUsd: number | null;
    systemOpeningKhr: number | null; systemClosingKhr: number | null;
    bankAmountUsd: number | null; bankAmountKhr: number | null; bankExtraKhr: number | null;
    settleType: string | null; settleUsd: number | null; settleKhr: number | null;
  }>) => {
    if (!team || !agent || !reportKey || !report) return;
    if (!hydrated.current) return; // never save before the DB restore completes
    payloadRef.current = { ...payloadRef.current, ...payload };
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveState("saving");
    const body = {
      team, agentUsername: agent, reportKey,
      rangeStart: report.rangeUsed.start, rangeEnd: report.rangeUsed.end,
      ...payloadRef.current,
      // the លុប្រូម៉ូសិន/លុយទឹក input was removed — always clear stored adjustments
      adjustmentUsd: null, adjustmentKhr: null,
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
    reportAmount: report?.totals?.net.USD != null ? Math.round(report.totals.net.USD * 100) : null,
    reportAvailable: !!report && report.state !== "EMPTY",
  });
  const khr = computePreview({
    systemOpening: openKhr.trim() ? toKhr(openKhr) : null,
    systemClosing: closeKhr.trim() ? toKhr(closeKhr) : null,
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

  // លុយចំណេញ ខাএ សរុប (KHR panel) = លុយរបាយការណ៍ (total ចំណេញខាត) −
  // total Promotion / លុយថែម typed in the table (KHR, whole riel).
  const promoKhrTotal = report ? report.rows.reduce((a, r) => a + (r.promotion ?? 0), 0) : 0;
  const bizGrandKhr =
    report?.totals?.net.KHR != null || promoKhrTotal !== 0
      ? Math.round(report?.totals?.net.KHR ?? 0) - Math.round(promoKhrTotal)
      : null;

  // Export/print snapshot: the FULL verification panel pair as shown on screen.
  const exportSnap = useMemo<VerificationExport>(() => {
    const reportNetUsd = fmtUsd(report?.totals?.net.USD != null ? Math.round(report.totals.net.USD * 100) : null);
    const reportNetKhr = fmtKhr(report?.totals?.net.KHR != null ? Math.round(report.totals.net.KHR) : null);
    const settleTag = settleType === "WIN" ? "ឈ្នះ" : settleType === "LOSE" ? "ចាញ់" : "";
    return {
      usd: [
        { label: "លុយម៉ាស៉ីនបើក", value: openUsd ? fmtUsd(toUsd(openUsd)) : "", kind: "input" },
        { label: "លុយម៉ាស៉ីនបិទ", value: closeUsd ? fmtUsd(toUsd(closeUsd)) : "", kind: "input" },
        { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: fmtUsd(usd.systemDiff), kind: "value" },
        { label: "លុយរបាយការណ៍", value: reportNetUsd, kind: "value" },
        { label: "ផ្ទៀងផ្ទាត់", value: signedUsd(usd.diff), kind: "result", statusLabel: usdStatus.label },
      ],
      khr: [
        { label: "លុយម៉ាស៉ីនបើក", value: openKhr ? fmtKhr(toKhr(openKhr)) : "", kind: "input" },
        { label: "លុយម៉ាស៉ីនបិទ", value: closeKhr ? fmtKhr(toKhr(closeKhr)) : "", kind: "input" },
        { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: fmtKhr(khr.systemDiff), kind: "value" },
        { label: "លុយរបាយការណ៍", value: reportNetKhr, kind: "value" },
        { label: "ផ្ទៀងផ្ទាត់", value: signedKhr(khr.diff), kind: "result", statusLabel: khrStatus.label },
      ],
      bank: [
        { label: "ចំនួន USD", value: bankUsd ? fmtUsd(toUsd(bankUsd)) : "", kind: "input" },
        { label: "ចំនួន KHR", value: bankKhr ? fmtKhr(toKhr(bankKhr)) : "", kind: "input" },
        { label: "Extra Balance", value: bankExtra ? fmtKhr(toKhr(bankExtra)) : "", kind: "input" },
      ],
      settle: [
        { label: "ចាញ់ / ឈ្នះ", value: settleTag, kind: "input" },
        { label: "ចំនួន USD", value: settleUsdAmt ? signedUsd(toUsd(settleUsdAmt)) : "", kind: "input" },
        { label: "ចំនួន KHR", value: settleKhrAmt ? signedKhr(toKhr(settleKhrAmt)) : "", kind: "input" },
      ],
      final: [
        { label: "លុយរបាយការណ៍ ($)", value: report?.totals?.net.USD != null ? fmtUsd(Math.round(report.totals.net.USD * 100)) : "", kind: "value" },
        { label: "លុយរបាយការណ៍ (៛)", value: reportNetKhr, kind: "value" },
        { label: "Promotion / លុយថែម", value: promoKhrTotal !== 0 ? fmtKhr(Math.round(promoKhrTotal)) : "", kind: "value" },
        { label: "លុយចំណេញ ខាត សរុប", value: acctKhr(bizGrandKhr), kind: "final" },
      ],
      savedAt: saved?.updatedAt ?? null,
    };
  }, [openUsd, closeUsd, openKhr, closeKhr, usd, khr, report, bizGrandKhr, usdStatus, khrStatus, bankUsd, bankKhr, bankExtra, settleType, settleUsdAmt, settleKhrAmt, saved]);

  useEffect(() => {
    onExpose?.(exportSnap);
  }, [exportSnap, onExpose]);

  return (
    <div>
      <div className="bg-white rounded-lg border overflow-hidden" style={{ borderColor: "#9DA6B5" }}>
        <div className="px-4 py-2.5 font-bold text-[13.5px]" style={{ background: "#F1F3F7", borderBottom: "1px solid #9DA6B5" }}>
          លទ្ធផលផ្ទៀងផ្ទាត់
          <span className="float-right text-[10.5px] font-normal text-[#9CA3AF] inline-flex items-center gap-1">
            {saveState === "saving" && <><Loader2 className="w-3 h-3 animate-spin" /> កំពុងរក្សាទុក…</>}
            {saveState === "saved" && "✓ បានរក្សាទុក"}
            {saveState === "error" && <span className="text-[#C00000]">{saveError}</span>}
            {saved && saveState !== "saving" && saveState !== "error" && saveState !== "saved" &&
              `បានរក្សាទុក ${new Date(saved.updatedAt).toLocaleString()}`}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3">
          {/* ---------------- USD ($) — left, blue theme ---------------- */}
          <VerificationPanel
            theme="usd"
            unit="$"
            rows={[
              { label: "លុយម៉ាស៉ីនបើក", type: "input", value: openUsd, onInput: (v) => { setOpenUsd(v); enqueueSave({ systemOpeningUsd: v.trim() ? toUsd(v) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null }); } },
              { label: "លុយម៉ាស៉ីនបិទ", type: "input", value: closeUsd, onInput: (v) => { setCloseUsd(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: v.trim() ? toUsd(v) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null }); } },
              { label: "លុយម៉ាស៉ីន ចំនេញខាត", type: "autoLightBlue", value: fmtUsd(usd.systemDiff) },
              { label: "លុយរបាយការណ៍", type: "report", value: fmtUsd(report?.totals?.net.USD != null ? Math.round(report.totals.net.USD * 100) : null) },
              { label: "ផ្ទៀងផ្ទាត់", type: "result", value: signedUsd(usd.diff), status: usdStatus },
            ]}
          />
          {/* ---------------- KHR (៛) — right, green theme ---------------- */}
          <VerificationPanel
            theme="khr"
            unit="៛"
            rows={[
              { label: "លុយម៉ាស៉ីនបើក", type: "input", value: openKhr, onInput: (v) => { setOpenKhr(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, systemOpeningKhr: v.trim() ? toKhr(v) : null, systemClosingKhr: closeKhr.trim() ? toKhr(closeKhr) : null }); } },
              { label: "លុយម៉ាស៉ីនបិទ", type: "input", value: closeKhr, onInput: (v) => { setCloseKhr(v); enqueueSave({ systemOpeningUsd: openUsd.trim() ? toUsd(openUsd) : null, systemClosingUsd: closeUsd.trim() ? toUsd(closeUsd) : null, systemOpeningKhr: openKhr.trim() ? toKhr(openKhr) : null, systemClosingKhr: v.trim() ? toKhr(v) : null }); } },
              { label: "លុយម៉ាស៉ីន ចំនេញខាត", type: "autoLightBlue", value: fmtKhr(khr.systemDiff) },
              { label: "លុយរបាយការណ៍", type: "report", value: fmtKhr(report?.totals?.net.KHR != null ? Math.round(report.totals.net.KHR) : null) },
              { label: "ផ្ទៀងផ្ទាត់", type: "result", value: signedKhr(khr.diff), status: khrStatus },
            ]}
          />
          {/* ---------------- Bank Balance — right side card ---------------- */}
          <div className="p-2.5 md:p-3" style={{ background: "#F5F3EA", borderRadius: 12, border: "1px solid #E3DDBB" }}>
            <div className="text-center px-2.5 py-1.5 font-bold text-[12.5px] tracking-wide" style={{ background: "linear-gradient(135deg, #B08D2E 0%, #D4AF37 100%)", color: "#FFFFFF", borderRadius: 8, marginBottom: 10 }}>
              Bank Balance
            </div>
            <table className="w-full text-[12px]" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
              <tbody>
                <tr>
                  <td className="font-semibold px-3 py-[7px] align-middle" style={{ background: "#F0EAD2", borderTop: "1px solid #E3DDBB", borderLeft: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB", width: "42%", borderRadius: "6px 0 0 0" }}>ចំនួន USD</td>
                  <td className="py-[4px] px-2.5" style={{ background: "#FFFFFF", borderTop: "1px solid #E3DDBB", borderRight: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB", width: "56%", borderRadius: "0 6px 0 0" }}>
                    <Input value={bankUsd} onChange={(e) => { setBankUsd(e.target.value); enqueueSave({ bankAmountUsd: e.target.value.trim() ? toUsd(e.target.value) : null }); }} className="text-right text-[12.5px] bg-white w-full h-8" inputMode="decimal" placeholder="0.00" />
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold px-3 py-[7px] align-middle" style={{ background: "#F0EAD2", borderTop: "1px solid #E3DDBB", borderLeft: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>ចំនួន KHR</td>
                  <td className="py-[4px] px-2.5" style={{ background: "#FFFFFF", borderTop: "1px solid #E3DDBB", borderRight: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>
                    <Input value={bankKhr} onChange={(e) => { setBankKhr(e.target.value); enqueueSave({ bankAmountKhr: e.target.value.trim() ? toKhr(e.target.value) : null }); }} className="text-right text-[12.5px] bg-white w-full h-8" inputMode="numeric" placeholder="0" />
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold px-3 py-[7px] align-middle" style={{ background: "#F0EAD2", borderTop: "1px solid #E3DDBB", borderLeft: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>Extra Balance</td>
                  <td className="py-[4px] px-2.5" style={{ background: "#FFFFFF", borderTop: "1px solid #E3DDBB", borderRight: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>
                    <Input value={bankExtra} onChange={(e) => { setBankExtra(e.target.value); enqueueSave({ bankExtraKhr: e.target.value.trim() ? toKhr(e.target.value) : null }); }} className="text-right text-[12.5px] bg-white w-full h-8" inputMode="numeric" placeholder="0" />
                  </td>
                </tr>
              </tbody>
            </table>
            {/* Settlement — ចាញ់/ឈ្នះ */}
            <div className="mt-3 text-center px-2.5 py-1.5 font-bold text-[12.5px] tracking-wide" style={{ background: "#7C9070", color: "#FFFFFF", borderRadius: 8, marginBottom: 10 }}>
              ការទូទាត់ Settlement
            </div>
            <table className="w-full text-[12px]" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
              <tbody>
                <tr>
                  <td className="font-semibold px-3 py-[7px] align-middle" style={{ background: "#F0EAD2", borderTop: "1px solid #E3DDBB", borderLeft: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB", width: "42%", borderRadius: "6px 0 0 0" }}>ចាញ់ / ឈ្នះ</td>
                  <td className="py-[4px] px-2.5" style={{ background: "#FFFFFF", borderTop: "1px solid #E3DDBB", borderRight: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB", width: "56%", borderRadius: "0 6px 0 0" }}>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => { const next = settleType === "LOSE" ? "" : "LOSE"; setSettleType(next); enqueueSave({ settleType: next || null }); }}
                        className={`flex-1 px-2 py-1 rounded-md text-[12px] font-semibold border transition-colors ${settleType === "LOSE" ? "bg-[#C00000] text-white border-[#C00000]" : "text-[#6B7280] border-[#E3DDBB] hover:bg-[#F4F2E8]"}`}
                      >
                        ចាញ់
                      </button>
                      <button
                        onClick={() => { const next = settleType === "WIN" ? "" : "WIN"; setSettleType(next); enqueueSave({ settleType: next || null }); }}
                        className={`flex-1 px-2 py-1 rounded-md text-[12px] font-semibold border transition-colors ${settleType === "WIN" ? "bg-[#1E7B34] text-white border-[#1E7B34]" : "text-[#6B7280] border-[#E3DDBB] hover:bg-[#F4F2E8]"}`}
                      >
                        ឈ្នះ
                      </button>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold px-3 py-[7px] align-middle" style={{ background: "#F0EAD2", borderTop: "1px solid #E3DDBB", borderLeft: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>ចំនួន USD</td>
                  <td className="py-[4px] px-2.5" style={{ background: "#FFFFFF", borderTop: "1px solid #E3DDBB", borderRight: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>
                    <Input value={settleUsdAmt} onChange={(e) => { setSettleUsdAmt(e.target.value); enqueueSave({ settleUsd: e.target.value.trim() ? (settleType === "LOSE" ? -Math.abs(toUsd(e.target.value) ?? 0) : Math.abs(toUsd(e.target.value) ?? 0)) : null }); }} className="text-right text-[12.5px] bg-white w-full h-8" inputMode="decimal" placeholder="0.00" />
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold px-3 py-[7px] align-middle" style={{ background: "#F0EAD2", borderTop: "1px solid #E3DDBB", borderLeft: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>ចំនួន KHR</td>
                  <td className="py-[4px] px-2.5" style={{ background: "#FFFFFF", borderTop: "1px solid #E3DDBB", borderRight: "1px solid #E3DDBB", borderBottom: "1px solid #E3DDBB" }}>
                    <Input value={settleKhrAmt} onChange={(e) => { setSettleKhrAmt(e.target.value); enqueueSave({ settleKhr: e.target.value.trim() ? (settleType === "LOSE" ? -Math.abs(toKhr(e.target.value) ?? 0) : Math.abs(toKhr(e.target.value) ?? 0)) : null }); }} className="text-right text-[12.5px] bg-white w-full h-8" inputMode="numeric" placeholder="0" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* -------- separate FINAL verification section: លុយចំណេញ ខាត សរុប -------- */}
        <div className="px-3 pb-3">
          <div className="p-2.5 md:p-3" style={{ background: "#F1F5EC", borderRadius: 12, border: "1px solid #B7CCA8" }}>
            <div
              className="text-center px-2.5 py-1.5 font-bold text-[12.5px] tracking-wide"
              style={{ background: "#375623", color: "#FFFFFF", borderRadius: 8, marginBottom: 10 }}
            >
              ផ្ទៀងផ្ទាត់ចុងក្រោយ — លុយចំណេញ ខាត សរុប
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {[
                { label: "លុយរបាយការណ៍ ($)", value: report?.totals?.net.USD != null ? fmtUsd(Math.round(report.totals.net.USD * 100)) : "" },
                { label: "លុយរបាយការណ៍ (៛)", value: report?.totals?.net.KHR != null ? fmtKhr(Math.round(report.totals.net.KHR)) : "" },
                { label: "Promotion / លុយថែម", value: promoKhrTotal !== 0 ? fmtKhr(Math.round(promoKhrTotal)) : "" },
                { label: "លុយចំណេញ ខាត សរុប", value: acctKhr(bizGrandKhr), strong: true },
              ].map((b) => {
                const neg = b.strong && bizGrandKhr != null && bizGrandKhr < 0;
                return (
                <div
                  key={b.label}
                  className="px-3 py-2.5 rounded-lg text-right"
                  style={{ background: b.strong ? (neg ? "#C00000" : "#A9D08E") : "#FFFFFF", border: `1px solid ${neg ? "#8B0000" : "#B7CCA8"}` }}
                >
                  <div className={`text-[10.5px] text-left font-semibold ${neg ? "text-[#FFD9D9]" : "text-[#495057]"}`}>{b.label}</div>
                  <div className={`text-[14px] tabular-nums font-bold ${neg ? "text-white" : "text-[#17212B]"}`}>{b.value || "—"}</div>
                </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* audit history */}
      <div className="mt-2 px-0.5">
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
  usd: {
    panelBg: "#EAF3FC",
    panelBorder: "#BBD7F0",
    headerBg: "linear-gradient(135deg, #1D4ED8 0%, #3B82F6 100%)",
    headerText: "#FFFFFF",
    labelBg: "#DDEBF7",
    rowLine: "#CFE3F7",
  },
  khr: {
    panelBg: "#EDF7EC",
    panelBorder: "#BFE3BC",
    headerBg: "linear-gradient(135deg, #2E7D32 0%, #4CAF50 100%)",
    headerText: "#FFFFFF",
    labelBg: "#E2EFDA",
    rowLine: "#D4EACF",
  },
} as const;

function VerificationPanel(props: { theme: "usd" | "khr"; unit: string; rows: PanelRow[] }) {
  const t = THEMES[props.theme];

  return (
    <div
      className="p-2.5 md:p-3"
      style={{ background: t.panelBg, borderRadius: 12, border: `1px solid ${t.panelBorder}` }}
    >
      <div
        className="text-center px-2.5 py-1.5 font-bold text-[12.5px] tracking-wide"
        style={{ background: t.headerBg, color: t.headerText, borderRadius: 8, marginBottom: 10 }}
      >
        {props.theme === "usd" ? "USD ($)" : "KHR (៛)"}
      </div>
      <table className="w-full text-[12px]" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
        <tbody>
          {props.rows.map((row, idx) => (
            <tr key={row.label}>
              <td
                className="font-semibold px-3 py-[7px] align-middle"
                style={{ background: t.labelBg, borderTop: `1px solid ${t.rowLine}`, borderLeft: `1px solid ${t.rowLine}`, borderBottom: `1px solid ${t.rowLine}`, width: "42%", borderRadius: idx === 0 ? "6px 0 0 0" : 0 }}
              >
                {row.label}
              </td>
              {row.type === "input" ? (
                <td
                  className="py-[4px] px-2.5"
                  style={{ background: "#FFFFFF", borderTop: `1px solid ${t.rowLine}`, borderRight: `1px solid ${t.rowLine}`, borderBottom: `1px solid ${t.rowLine}`, width: "56%", borderRadius: idx === 0 ? "0 6px 0 0" : 0 }}
                >
                  <Input
                    value={row.value}
                    onChange={(e) => row.onInput?.(e.target.value)}
                    className="text-right text-[12.5px] bg-white w-full h-8"
                    inputMode={props.theme === "usd" ? "decimal" : "numeric"}
                    placeholder={props.theme === "usd" ? "0.00" : "0"}
                  />
                </td>
              ) : row.type === "result" ? (
                <td
                  className="text-right px-3 py-[7px] tabular-nums font-bold"
                  style={{ background: "#FFFFFF", borderTop: `1px solid ${t.rowLine}`, borderRight: `1px solid ${t.rowLine}`, borderBottom: `1px solid ${t.rowLine}` }}
                >
                  <span className={row.status?.cls}>{row.status?.label}</span>
                  <span className={`ml-1.5 ${row.status?.cls ?? ""}`}>{row.value === "" ? "—" : row.value}</span>
                </td>
              ) : row.type === "autoFinalDarkGreen" ? (
                <td
                  className="text-right px-3 py-[7px] tabular-nums font-bold text-[#17212B]"
                  style={{ background: "#A9D08E", borderTop: `1px solid ${t.rowLine}`, borderRight: `1px solid ${t.rowLine}`, borderBottom: `1px solid ${t.rowLine}`, borderRadius: "0 6px 6px 0" }}
                >
                  {row.value || "—"}
                </td>
              ) : (
                <td
                  className="text-right px-3 py-[7px] tabular-nums"
                  style={{
                    background: row.type === "autoLightBlue" ? "#DDEBF7" : "#EAEDEF",
                    borderTop: `1px solid ${t.rowLine}`,
                    borderRight: `1px solid ${t.rowLine}`,
                    borderBottom: `1px solid ${t.rowLine}`,
                  }}
                >
                  {row.value || "—"}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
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

function rangeSignature(r: LedgerResponse): string {
  const ru = r.rangeUsed;
  return `${ru.start}${ru.startTime ? "T" + ru.startTime : ""}..${ru.end}${ru.endTime ? "T" + ru.endTime : ""}`;
}

export default Sb24VerificationSection;

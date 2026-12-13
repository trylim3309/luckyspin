"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ClipboardList,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Check,
  Calculator,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  PencilLine,
  Banknote,
  ListChecks,
} from "lucide-react";
import {
  sanitizeAmountInput,
  computeFinalBalanceCents,
  getCheckingResult,
  formatCents,
  formatSignedCents,
  signedWinLostCents,
  parseToCents,
  buildCheckingReport,
  type CheckingInputs,
  type WinLostType,
} from "./calculation";

// Visible labels are the exact Khmer strings specified for this page
// (staff-facing tool — Khmer only, no English subtitles), so they are
// hardcoded instead of routed through the language dictionaries.
const L = {
  title: "របាយការណ៍ផ្ទៀងផ្ទាត់",
  reset: "សម្អាត",
  inputData: "ទិន្នន័យបញ្ចូល",
  oldBalance: "លុយចាស់",
  winLost: "ចាញ់/ឈ្នះ",
  lost: "ចាញ់",
  win: "ឈ្នះ",
  extraMoney: "លុយថែម",
  newBalance: "លុយសល់ជាក់ស្តែង",
  summary: "សង្ខេបការគណនា",
  finalBalance: "សមតុល្យចុងក្រោយ",
  results: "លទ្ធផល",
  copy: "ចម្លងរបាយការណ៍",
  copied: "បានចម្លងរបាយការណ៍ដោយជោគជ័យ",
  copyFailed: "មិនអាចចម្លងបានទេ សូមព្យាយាមម្តងទៀត",
};

const FONT_STACK = 'var(--font-noto-sans-khmer), "Khmer Battambang", "Noto Sans Khmer", sans-serif';

const CARD_STYLE = {
  background: "#FFFFFF",
  border: "1px solid #EAEBF1",
  borderRadius: "16px",
  boxShadow: "0 1px 2px rgba(15,20,40,0.04)",
} as React.CSSProperties;

export default function ReportCheckerPage() {
  const [oldBalance, setOldBalance] = useState("");
  const [winLostType, setWinLostType] = useState<WinLostType>("win");
  const [winLostAmount, setWinLostAmount] = useState("");
  const [extraMoney, setExtraMoney] = useState("");
  const [newBalance, setNewBalance] = useState("");

  const inputs: CheckingInputs = useMemo(
    () => ({ oldBalance, winLostType, winLostAmount, extraMoney, newBalance }),
    [oldBalance, winLostType, winLostAmount, extraMoney, newBalance]
  );

  // Single source of truth for the calculation result — derived, not stored,
  // so the displayed balance can never drift out of sync with the inputs.
  const finalBalanceCents = useMemo(() => computeFinalBalanceCents(inputs), [inputs]);
  const result = useMemo(() => getCheckingResult(finalBalanceCents), [finalBalanceCents]);

  const handleReset = () => {
    setOldBalance("");
    setWinLostType("win");
    setWinLostAmount("");
    setExtraMoney("");
    setNewBalance("");
  };

  const handleCopy = async () => {
    const report = buildCheckingReport(inputs, finalBalanceCents);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(report);
      } else {
        copyWithLegacyFallback(report);
      }
      toast.success(L.copied);
    } catch {
      // Clipboard API can reject (permissions, insecure context) — try the
      // fallback once before reporting failure.
      if (copyWithLegacyFallback(report)) {
        toast.success(L.copied);
      } else {
        toast.error(L.copyFailed);
      }
    }
  };

  const winLostCents = signedWinLostCents(winLostAmount, winLostType);
  const extraCents = parseToCents(extraMoney) ?? 0;
  const oldCents = parseToCents(oldBalance) ?? 0;
  const newCents = parseToCents(newBalance) ?? 0;
  const amountSign = winLostType === "win" ? "+" : "−";

  const resultIsShortage = result.type === "shortage";
  const resultIsSurplus = result.type === "surplus";
  const ResultIcon = resultIsShortage ? ArrowDownRight : resultIsSurplus ? ArrowUpRight : CheckCircle2;
  const resultIconBg = resultIsShortage
    ? "rgba(255, 112, 122, 0.16)"
    : resultIsSurplus
      ? "rgba(74, 222, 128, 0.16)"
      : "rgba(255, 255, 255, 0.14)";

  return (
    <div
      dir="ltr"
      style={{
        fontFamily: FONT_STACK,
        maxWidth: "780px",
        margin: "0 auto",
        padding: "18px 16px 28px",
      }}
    >
      {/* Page header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0 }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "12px",
              background: "#FFFFFF",
              border: "1px solid #EAEBF1",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: "0 1px 3px rgba(15,20,40,0.06)",
            }}
          >
            <ClipboardList style={{ width: "19px", height: "19px", color: "#2563EB" }} />
          </div>
          <h1
            style={{
              fontSize: "17px",
              fontWeight: 700,
              color: "#1A1D27",
              margin: 0,
              lineHeight: 1.55,
            }}
          >
            {L.title}
          </h1>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="rc-btn-press"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "7px",
            padding: "8px 15px",
            borderRadius: "12px",
            background: "#FFFFFF",
            border: "1px solid #EAEBF1",
            fontFamily: "inherit",
            fontSize: "13.5px",
            fontWeight: 600,
            color: "#5A6072",
            cursor: "pointer",
            boxShadow: "0 1px 3px rgba(15,20,40,0.06)",
            transition: "background 0.18s ease, color 0.18s ease",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = "#F3F4F8"; e.currentTarget.style.color = "#DC2626"; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = "#FFFFFF"; e.currentTarget.style.color = "#5A6072"; }}
        >
          <RotateCcw style={{ width: "15px", height: "15px" }} />
          {L.reset}
        </button>
      </div>

      {/* Sectioned area: entry sections left, summary + result right on wide screens */}
      <div className="rc-upper-grid" style={{ display: "grid", gap: "16px", marginTop: "14px", alignItems: "start" }}>
        {/* Left column */}
        <div style={{ display: "grid", gap: "16px", minWidth: 0 }}>
          <Section icon={PencilLine} title={L.inputData}>
            <div style={{ ...CARD_STYLE, padding: "4px 16px" }}>
              <FieldRow label={L.oldBalance} htmlFor="rc-old-balance">
                <AmountField id="rc-old-balance" ariaLabel={L.oldBalance} value={oldBalance}
                  onChange={(v) => setOldBalance(sanitizeAmountInput(v))} prefix="៛" />
              </FieldRow>

              <FieldRow label={L.winLost}>
                <div className="rc-wl">
                  <div className="rc-seg" role="group" aria-label={L.winLost}>
                    <SegButton
                      kind="lost"
                      selected={winLostType === "lost"}
                      label={L.lost}
                      icon={TrendingDown}
                      onClick={() => setWinLostType("lost")}
                    />
                    <SegButton
                      kind="win"
                      selected={winLostType === "win"}
                      label={L.win}
                      icon={TrendingUp}
                      onClick={() => setWinLostType("win")}
                    />
                  </div>
                  <div className="rc-wl-amount">
                    <AmountField id="rc-win-lost-amount" ariaLabel={L.winLost} value={winLostAmount}
                      onChange={(v) => setWinLostAmount(sanitizeAmountInput(v))} prefix={`${amountSign} ៛`} />
                  </div>
                </div>
              </FieldRow>

              <FieldRow label={L.extraMoney} htmlFor="rc-extra-money">
                <AmountField id="rc-extra-money" ariaLabel={L.extraMoney} value={extraMoney}
                  onChange={(v) => setExtraMoney(sanitizeAmountInput(v))} prefix="៛" />
              </FieldRow>
            </div>
          </Section>

          <Section icon={Banknote} title={L.newBalance}>
            <div style={{ ...CARD_STYLE, padding: "12px 16px" }}>
              <AmountField id="rc-new-balance" ariaLabel={L.newBalance} value={newBalance}
                onChange={(v) => setNewBalance(sanitizeAmountInput(v))} prefix="៛" />
            </div>
          </Section>
        </div>

        {/* Right column */}
        <div style={{ display: "grid", gap: "16px", minWidth: 0 }}>
          <Section icon={ListChecks} title={L.summary}>
            <div style={{ ...CARD_STYLE, padding: "2px 16px" }}>
              <div className="rc-summary-grid">
                <SummaryRow
                  label={L.oldBalance}
                  amount={oldCents > 0 ? formatCents(oldCents) : formatSignedCents(oldCents)}
                />
                <SummaryRow
                  label={winLostType === "win" ? L.win : L.lost}
                  amount={formatSignedCents(winLostCents)}
                  amountColor={winLostType === "win" ? "#16A34A" : "#DC2626"}
                />
                <SummaryRow label={L.extraMoney} amount={formatSignedCents(extraCents)} />
                <SummaryRow label={L.newBalance} amount={formatSignedCents(newCents)} />
              </div>
            </div>
          </Section>

          <Section icon={Calculator} title={L.results}>
            <div
              style={{
                background: "#101218",
                borderRadius: "18px",
                padding: "18px",
                border: "1px solid rgba(37, 99, 235, 0.32)",
                boxShadow: "0 10px 26px rgba(16, 18, 24, 0.18)",
              }}
            >
              <span style={{ fontSize: "13px", fontWeight: 500, color: "#98A0B3", display: "block" }}>
                {L.finalBalance}
              </span>
              <div
                style={{
                  fontSize: "28px",
                  fontWeight: 700,
                  color: "#FFFFFF",
                  marginTop: "6px",
                  fontVariantNumeric: "tabular-nums",
                  letterSpacing: "0.01em",
                  lineHeight: 1.4,
                  transition: "color 0.2s ease",
                }}
              >
                {formatSignedCents(finalBalanceCents)}
              </div>

              <div style={{ height: "1px", background: "rgba(255, 255, 255, 0.1)", margin: "13px 0" }} />

              <div
                className="rc-result-row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  transition: "color 0.2s ease",
                  color: result.color,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: 0 }}>
                  <span
                    style={{
                      width: "30px",
                      height: "30px",
                      borderRadius: "9px",
                      background: resultIconBg,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      transition: "background 0.2s ease",
                    }}
                  >
                    <ResultIcon style={{ width: "16px", height: "16px", color: result.color, transition: "color 0.2s ease" }} />
                  </span>
                  <span style={{ fontSize: "14.5px", fontWeight: 600, lineHeight: 1.55 }}>{result.label}</span>
                </div>
                <span style={{ fontSize: "14.5px", fontWeight: 600, fontVariantNumeric: "tabular-nums", lineHeight: 1.55 }}>
                  {formatCents(result.amountCents)}
                </span>
              </div>
            </div>
          </Section>
        </div>
      </div>

      {/* Copy Report */}
      <button
        type="button"
        onClick={handleCopy}
        className="rc-btn-press"
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "9px",
          padding: "13px",
          marginTop: "12px",
          borderRadius: "14px",
          background: "#101218",
          border: "1px solid rgba(37, 99, 235, 0.32)",
          fontFamily: "inherit",
          fontSize: "14.5px",
          fontWeight: 600,
          color: "#FFFFFF",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(16, 18, 24, 0.22)",
          transition: "opacity 0.18s ease",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.opacity = "0.88"; }}
        onMouseLeave={(e) => { e.currentTarget.style.opacity = "1"; }}
      >
        <Copy style={{ width: "16px", height: "16px" }} />
        {L.copy}
      </button>

      <style>{`
        .rc-input {
          width: 100%;
          border: 1.5px solid #E2E4EA;
          border-radius: 12px;
          padding: 10px 14px 10px 44px;
          font-family: inherit;
          font-size: 15px;
          font-weight: 600;
          color: #1A1D27;
          background: #FFFFFF;
          outline: none;
          font-variant-numeric: tabular-nums;
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
        }
        .rc-input::placeholder { color: #B0B4C4; font-weight: 500; }
        .rc-input:focus {
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.13);
        }
        .rc-btn-press:active { transform: scale(0.97); }
        .rc-btn-press { transition: transform 0.15s ease, opacity 0.18s ease, background 0.18s ease, color 0.18s ease; }
        /* Input rows: label left, box right */
        .rc-row {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 11px 0;
        }
        .rc-row + .rc-row { border-top: 1px solid #EAEBF1; }
        .rc-row-label {
          flex: 0 1 150px;
          min-width: 118px;
          font-size: 13px;
          font-weight: 600;
          color: #5A6072;
          line-height: 1.6;
        }
        .rc-row-field { flex: 1 1 auto; min-width: 0; }
        /* Win/Lost segmented switch + signed amount share one line,
           wrapping gracefully when the space is tight */
        .rc-wl { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .rc-wl-amount { flex: 1 1 190px; min-width: 0; }
        .rc-seg {
          display: flex;
          flex: 1 1 200px;
          max-width: 270px;
          min-width: 150px;
          gap: 3px;
          padding: 3px;
          background: #EEF0F5;
          border: 1px solid #E2E4EA;
          border-radius: 12px;
        }
        .rc-seg-btn {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 8px 8px;
          border: none;
          border-radius: 9px;
          background: transparent;
          font-family: inherit;
          font-size: 13.5px;
          font-weight: 600;
          color: #5A6072;
          cursor: pointer;
          transition: background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
        }
        .rc-seg-btn:hover { color: #1A1D27; }
        .rc-seg-check {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 15px;
          height: 15px;
          border-radius: 50%;
          flexShrink: 0;
          color: #FFFFFF;
          opacity: 0;
          transform: scale(0.5);
          transition: opacity 0.18s ease, transform 0.18s ease, background 0.18s ease;
        }
        .rc-seg-btn.rc-seg-on .rc-seg-check { opacity: 1; transform: scale(1); }
        .rc-seg-btn.rc-seg-lost.rc-seg-on {
          background: rgba(229, 72, 77, 0.1);
          color: #DC2626;
          box-shadow: inset 0 0 0 1.5px #E5484D;
        }
        .rc-seg-btn.rc-seg-lost.rc-seg-on .rc-seg-check { background: #E5484D; }
        .rc-seg-btn.rc-seg-win.rc-seg-on {
          background: rgba(34, 197, 94, 0.1);
          color: #16A34A;
          box-shadow: inset 0 0 0 1.5px #22C55E;
        }
        .rc-seg-btn.rc-seg-win.rc-seg-on .rc-seg-check { background: #22C55E; }
        /* Sections: small icon + Khmer title above each card */
        .rc-section-icon {
          width: 24px;
          height: 24px;
          border-radius: 8px;
          background: rgba(37, 99, 235, 0.09);
          color: #2563EB;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .rc-section-title {
          font-size: 13px;
          font-weight: 700;
          color: #1A1D27;
          line-height: 1.6;
        }
        /* Summary rows separated by hairlines, matching the input card */
        .rc-summary-grid { display: grid; grid-template-columns: 1fr; }
        .rc-summary-grid > div + div { border-top: 1px solid #EAEBF1; }
        .rc-summary-grid > div { padding: 9px 0; }
        /* Two columns only when there is real room for them */
        .rc-upper-grid { grid-template-columns: 1fr; }
        @media (min-width: 1140px) {
          .rc-upper-grid { grid-template-columns: 7fr 5fr; }
        }
        @media (max-width: 560px) {
          .rc-row { flex-direction: column; align-items: stretch; gap: 6px; padding: 8px 0; }
          .rc-row-label { flex: none; }
          .rc-wl { flex-direction: column; align-items: stretch; gap: 7px; }
          .rc-wl-amount { flex: none; }
          .rc-seg { flex: none; max-width: none; }
          .rc-seg-btn { padding: 7px 6px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .rc-input, .rc-btn-press, .rc-seg-btn, .rc-seg-check, .rc-result-row, .rc-result-row * { transition: none !important; }
        }
        /* Dark theme: the calculator card is intentionally always black;
           inputs/labels follow the admin dark overrides. */
        html.dark .rc-input {
          background: #121826;
          border-color: rgba(255, 255, 255, 0.12);
          color: #E5E9F0;
        }
        html.dark .rc-input:focus {
          border-color: #2563EB;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.25);
        }
        html.dark .rc-section-icon {
          background: rgba(37, 99, 235, 0.24);
          color: #7C9CF5;
        }
        html.dark .rc-section-title { color: #E5E9F0; }
        html.dark .rc-seg {
          background: rgba(255, 255, 255, 0.06);
          border-color: rgba(255, 255, 255, 0.12);
        }
        html.dark .rc-seg-btn { color: #9AA2B1; }
        html.dark .rc-seg-btn:hover { color: #E5E9F0; }
      `}</style>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section style={{ minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px", paddingLeft: "2px" }}>
        <span className="rc-section-icon">
          <Icon style={{ width: "13px", height: "13px" }} />
        </span>
        <span className="rc-section-title">{title}</span>
      </div>
      {children}
    </section>
  );
}

function FieldRow({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rc-row">
      <label className="rc-row-label" htmlFor={htmlFor}>{label}</label>
      <div className="rc-row-field">{children}</div>
    </div>
  );
}

function AmountField({
  id,
  ariaLabel,
  value,
  onChange,
  prefix,
}: {
  id: string;
  ariaLabel: string;
  value: string;
  onChange: (v: string) => void;
  prefix: string;
}) {
  return (
    <div style={{ position: "relative" }}>
      <span
        style={{
          position: "absolute",
          left: "13px",
          top: "50%",
          transform: "translateY(-50%)",
          fontSize: "14px",
          fontWeight: 600,
          color: "#8A8FA3",
          fontVariantNumeric: "tabular-nums",
          pointerEvents: "none",
          display: "flex",
          gap: "5px",
          whiteSpace: "nowrap",
        }}
      >
        {prefix}
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="rc-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0"
        aria-label={ariaLabel}
      />
    </div>
  );
}

function SegButton({
  kind,
  selected,
  label,
  icon: Icon,
  onClick,
}: {
  kind: "win" | "lost";
  selected: boolean;
  label: string;
  icon: React.ElementType;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-selected={selected}
      className={`rc-seg-btn rc-seg-${kind}${selected ? " rc-seg-on" : ""}`}
    >
      <Icon style={{ width: "15px", height: "15px", flexShrink: 0 }} />
      <span style={{ whiteSpace: "nowrap" }}>{label}</span>
      <span className="rc-seg-check" aria-hidden="true">
        <Check style={{ width: "11px", height: "11px" }} />
      </span>
    </button>
  );
}

function SummaryRow({
  label,
  amount,
  amountColor,
}: {
  label: string;
  amount: string;
  amountColor?: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        padding: "4px 0",
        fontSize: "13.5px",
        fontWeight: 600,
        lineHeight: 1.6,
      }}
    >
      <span style={{ color: "#5A6072" }}>{label}</span>
      <span style={{ color: amountColor || "#1A1D27", fontVariantNumeric: "tabular-nums" }}>{amount}</span>
    </div>
  );
}

// Clipboard fallback for insecure contexts / older browsers.
function copyWithLegacyFallback(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

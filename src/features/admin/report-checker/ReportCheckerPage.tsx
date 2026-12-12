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
        maxWidth: "680px",
        margin: "0 auto",
        padding: "24px 16px 48px",
      }}
    >
      {/* Page header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "13px",
              background: "#FFFFFF",
              border: "1px solid #EAEBF1",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: "0 1px 3px rgba(15,20,40,0.06)",
            }}
          >
            <ClipboardList style={{ width: "21px", height: "21px", color: "#2563EB" }} />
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
            padding: "9px 16px",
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

      {/* Input section */}
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #EAEBF1",
          borderRadius: "16px",
          padding: "20px",
          marginTop: "18px",
          boxShadow: "0 1px 2px rgba(15,20,40,0.04)",
        }}
      >
        {/* Input 1: Old balance */}
        <AmountField
          id="rc-old-balance"
          label={L.oldBalance}
          value={oldBalance}
          onChange={(v) => setOldBalance(sanitizeAmountInput(v))}
          prefix="៛"
        />

        {/* Input 2: Win/Lost type + amount */}
        <div style={{ marginTop: "18px" }}>
          <FieldLabel>{L.winLost}</FieldLabel>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
            <TypeButton
              selected={winLostType === "lost"}
              palette={{
                text: "#DC2626",
                border: "#E5484D",
                bg: "rgba(229, 72, 77, 0.09)",
                icon: TrendingDown,
                check: true,
              }}
              label={L.lost}
              sign="(−)"
              onClick={() => setWinLostType("lost")}
            />
            <TypeButton
              selected={winLostType === "win"}
              palette={{
                text: "#16A34A",
                border: "#22C55E",
                bg: "rgba(34, 197, 94, 0.09)",
                icon: TrendingUp,
                check: false,
              }}
              label={L.win}
              sign="(+)"
              onClick={() => setWinLostType("win")}
            />
          </div>
          <div style={{ marginTop: "10px" }}>
            <AmountField
              id="rc-win-lost-amount"
              label=""
              value={winLostAmount}
              onChange={(v) => setWinLostAmount(sanitizeAmountInput(v))}
              prefix={`${amountSign} ៛`}
            />
          </div>
        </div>

        {/* Input 3: Extra money */}
        <div style={{ marginTop: "18px" }}>
          <AmountField
            id="rc-extra-money"
            label={L.extraMoney}
            value={extraMoney}
            onChange={(v) => setExtraMoney(sanitizeAmountInput(v))}
            prefix="៛"
          />
        </div>

        {/* Input 4: Actual remaining balance */}
        <div style={{ marginTop: "18px" }}>
          <AmountField
            id="rc-new-balance"
            label={L.newBalance}
            value={newBalance}
            onChange={(v) => setNewBalance(sanitizeAmountInput(v))}
            prefix="៛"
          />
        </div>

        {/* Calculation summary */}
        <div style={{ marginTop: "20px", borderTop: "1px solid #EAEBF1", paddingTop: "16px" }}>
          <div
            style={{
              fontSize: "12px",
              fontWeight: 700,
              color: "#8A8FA3",
              letterSpacing: "0.02em",
              marginBottom: "10px",
            }}
          >
            {L.summary}
          </div>
          <SummaryRow
            label={L.oldBalance}
            amount={(parseToCents(oldBalance) ?? 0) > 0 ? formatCents(parseToCents(oldBalance) ?? 0) : formatSignedCents(parseToCents(oldBalance) ?? 0)}
          />
          <SummaryRow
            label={winLostType === "win" ? L.win : L.lost}
            amount={formatSignedCents(winLostCents)}
            amountColor={winLostType === "win" ? "#16A34A" : "#DC2626"}
          />
          <SummaryRow label={L.extraMoney} amount={formatSignedCents(extraCents)} />
          <SummaryRow label={L.newBalance} amount={formatSignedCents(parseToCents(newBalance) ?? 0)} last />
        </div>
      </div>

      {/* Results section */}
      <div style={{ marginTop: "22px" }}>
        <div
          style={{
            fontSize: "12px",
            fontWeight: 700,
            color: "#8A8FA3",
            letterSpacing: "0.02em",
            marginBottom: "10px",
          }}
        >
          {L.results}
        </div>
        <div
          style={{
            background: "#101218",
            borderRadius: "18px",
            padding: "22px",
            border: "1px solid rgba(37, 99, 235, 0.32)",
            boxShadow: "0 10px 26px rgba(16, 18, 24, 0.18)",
          }}
          className="rc-result-card"
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
                <Calculator style={{ width: "15px", height: "15px", color: "#7C9CF5" }} />
                <span style={{ fontSize: "13px", fontWeight: 500, color: "#98A0B3" }}>{L.finalBalance}</span>
              </div>
              <div
                style={{
                  fontSize: "30px",
                  fontWeight: 700,
                  color: "#FFFFFF",
                  marginTop: "8px",
                  fontVariantNumeric: "tabular-nums",
                  letterSpacing: "0.01em",
                  lineHeight: 1.4,
                }}
              >
                {formatSignedCents(finalBalanceCents)}
              </div>
            </div>
          </div>

          <div style={{ height: "1px", background: "rgba(255, 255, 255, 0.1)", margin: "16px 0" }} />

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
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <span
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "10px",
                  background: resultIconBg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  transition: "background 0.2s ease",
                }}
              >
                <ResultIcon style={{ width: "17px", height: "17px", color: result.color, transition: "color 0.2s ease" }} />
              </span>
              <span style={{ fontSize: "15px", fontWeight: 600, lineHeight: 1.55 }}>{result.label}</span>
            </div>
            <span style={{ fontSize: "15px", fontWeight: 600, fontVariantNumeric: "tabular-nums", lineHeight: 1.55 }}>
              {formatCents(result.amountCents)}
            </span>
          </div>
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
          padding: "14px",
          marginTop: "22px",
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
          border-radius: 13px;
          padding: 12px 14px 12px 46px;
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
        @media (max-width: 480px) {
          .rc-result-card { padding: 18px !important; }
        }
        @media (prefers-reduced-motion: reduce) {
          .rc-input, .rc-btn-press, .rc-result-row, .rc-result-row * { transition: none !important; }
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
      `}</style>
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: "13px", fontWeight: 600, color: "#5A6072", marginBottom: "8px", lineHeight: 1.6 }}>
      {children}
    </div>
  );
}

function AmountField({
  id,
  label,
  value,
  onChange,
  prefix,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  prefix: string;
}) {
  return (
    <div>
      {label && <FieldLabel>{label}</FieldLabel>}
      <div style={{ position: "relative" }}>
        <span
          style={{
            position: "absolute",
            left: "14px",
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
          aria-label={label || "ចំនួន"}
        />
      </div>
    </div>
  );
}

function TypeButton({
  selected,
  palette,
  label,
  sign,
  onClick,
}: {
  selected: boolean;
  palette: { text: string; border: string; bg: string; icon: React.ElementType; check: boolean };
  label: string;
  sign: string;
  onClick: () => void;
}) {
  const Icon = palette.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
        padding: "12px 14px",
        borderRadius: "13px",
        border: `1.5px solid ${selected ? palette.border : "#E2E4EA"}`,
        background: selected ? palette.bg : "#FFFFFF",
        fontFamily: "inherit",
        fontSize: "14px",
        fontWeight: 600,
        color: selected ? palette.text : "#5A6072",
        cursor: "pointer",
        transition: "border-color 0.18s ease, background 0.18s ease, color 0.18s ease",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
        <Icon style={{ width: "16px", height: "16px", flexShrink: 0 }} />
        <span style={{ whiteSpace: "nowrap" }}>
          {label} <span style={{ fontWeight: 700 }}>{sign}</span>
        </span>
      </span>
      <span
        style={{
          width: "17px",
          height: "17px",
          borderRadius: "50%",
          background: selected ? palette.text : "transparent",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          opacity: selected ? 1 : 0,
          transition: "opacity 0.18s ease, background 0.18s ease",
          color: "#FFFFFF",
        }}
      >
        <Check style={{ width: "11px", height: "11px" }} />
      </span>
    </button>
  );
}

function SummaryRow({
  label,
  amount,
  amountColor,
  last = false,
}: {
  label: string;
  amount: string;
  amountColor?: string;
  last?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        padding: "7px 0",
        marginBottom: last ? 0 : undefined,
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

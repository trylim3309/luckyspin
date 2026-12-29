// SB24 Daily Report workbook builder — single source of truth for the Excel
// export. Used by BOTH the browser (Excel button) and Node-side verification
// scripts, so the generated file is always the exact same report layout:
// title, two-level 13-column table, colored total, then the three-panel
// verification block (USD blue / KHR green / Bank Balance gold + Settlement).
//
// Pure module: no DOM. The caller triggers the download.

export interface SheetPanelRow {
  label: string;
  value: string;
  kind: "value" | "input" | "final" | "result";
  statusLabel?: string;
}

export interface SheetInput {
  report: {
    title: string;
    team: string;
    agentUsername: string;
  };
  rows: {
    account: string;
    name: string | null;
    bankIn: string;
    firstTime: string | null;
    deposit: { USD: number | null; KHR: number | null };
    withdraw: { USD: number | null; KHR: number | null };
    net: { USD: number | null; KHR: number | null };
    promotion: number | null; // manual KHR entry
    channels: string[];
  }[];
  rangeLabel: string;
  verification: {
    usd: SheetPanelRow[];
    khr: SheetPanelRow[];
    bank: SheetPanelRow[];
    settle: SheetPanelRow[];
    final: SheetPanelRow[];
    savedAt?: string | null;
  } | null;
  screenTotals?: {
    deposit: { USD: number; KHR: number };
    withdraw: { USD: number; KHR: number };
    net: { USD: number; KHR: number };
    promotion: number;
  } | null;
  hasFilters?: boolean;
}

// ---- palette (report-page identity) ----
const C = {
  border: "D5DAD5", text: "17212B", data: "FFFFFF", alt: "FAFBFA",
  headBase: "C5DDB5", depHead: "548235", depSub: "A9D18E",
  wdHead: "C00000", wdSub: "F4B4B4", plHead: "2874A6", plSub: "BDD7EE",
  vUsdHead: "2563EB", vUsdPanel: "EAF3FC", vUsdLabel: "DCE9F5", vUsdBorder: "C6DDF5",
  vKhrHead: "368D39", vKhrPanel: "EAF5E7", vKhrLabel: "DEEDD5", vKhrBorder: "C5E3BC",
  vBankHead: "BA982E", vBankPanel: "F5F2E6", vBankLabel: "EDE7CF", vBankBorder: "E2D9B8",
  finalHead: "375623", finalPanel: "F1F5EC", finalLabel: "E3EED8", finalBorder: "B7CCA8",
  settleHead: "829674", finalGreen: "375623",
  green: "1E7B34", red: "C00000", pending: "9CA3AF",
};

const isKhmer = (s: string): boolean => /[\u1780-\u17FF]/.test(s);
/** The khmer flag is implied by the text itself — dropped from options. */
/** Provider timestamps are UTC → display Cambodia time (+7). */
export function fmtKhmerTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(11, 19);
}

export async function buildDailyWorkbook(input: SheetInput): Promise<Uint8Array> {
  const XLSXmod = await import("xlsx-js-style");
  const XLSX = (XLSXmod as unknown as { default: typeof XLSXmod }).default ?? XLSXmod;
  const t = input.screenTotals ?? null;
  const totalLabel = input.hasFilters ? "Total (filtered)" : "Total";
  const pick = (v: number | null | undefined): number | null => (v == null ? null : v);
  const totals = {
    deposit: t ? t.deposit : null,
    withdraw: t ? t.withdraw : null,
    net: t ? t.net : null,
    promotion: t ? t.promotion : null,
  };

  type XlCell = { v?: string | number; s?: Record<string, unknown> };
  const borderAll = (color: string) => { const b = { style: "thin", color: { rgb: color } }; return { top: b, bottom: b, left: b, right: b }; };
  const mk = (
    v: string | number,
    o?: { bold?: boolean; size?: number; color?: string; fill?: string; borderColor?: string; align?: "left" | "center" | "right"; numFmt?: string; wrap?: boolean }
  ): XlCell => {
    const text = String(v);
    const style: Record<string, unknown> = {
      font: {
        name: isKhmer(text) ? "Khmer OS Siemreap" : "Calibri",
        sz: o?.size ?? 10,
        bold: !!o?.bold,
        ...(o?.color ? { color: { rgb: o.color } } : {}),
      },
      alignment: { horizontal: o?.align ?? "right", vertical: "center", wrapText: !!o?.wrap },
      border: borderAll(o?.borderColor ?? C.border),
    };
    if (o?.fill) style.fill = { patternType: "solid", fgColor: { rgb: o.fill } };
    if (o?.numFmt) style.numFmt = o.numFmt;
    return { v, s: style } as XlCell;
  };
  const blank = (fill: string, borderColor?: string): XlCell => mk("", { fill, borderColor, align: "left" });

  const ws = {
    "!cols": [], "!merges": [], "!rows": [],
    "!margins": [{ left: 0.4, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }],
  } as unknown as Record<string, unknown> & { "!cols": unknown[]; "!merges": unknown[]; "!rows": unknown[] };
  const set = (r: number, c: number, cell: XlCell) => { ws[XLSX.utils.encode_cell({ r, c })] = cell; };
  const span = (r0: number, c0: number, r1: number, c1: number) => { ws["!merges"].push({ s: { r: r0, c: c0 }, e: { r: r1, c: c1 } }); };

  // ---- title (row 0) ----
  set(0, 0, mk(`${input.report.title} — ${input.report.team} / ${input.report.agentUsername} (${input.rows.length} transactions)`, { bold: true, size: 14, align: "left"}));
  set(0, 7, mk(input.rangeLabel, { bold: true, size: 13, align: "center"}));
  span(0, 0, 0, 6);
  span(0, 7, 0, 12);

  // ---- grouped headers (rows 1-2) ----
  const topCols: [string, number][] = [["NO.", 0], ["TIME", 1], ["Name", 2], ["Account ID", 3], ["Bank IN", 4], ["Game Type", 5]];
  for (const [label, c] of topCols) {
    set(1, c, mk(label, { bold: true, fill: C.headBase, align: "center" }));
    set(2, c, blank(C.headBase));
    span(1, c, 2, c);
  }
  const groups: [string, string, string][] = [["ដាក់លុយ", C.depHead, "FFFFFF"], ["ដកលុយ", C.wdHead, "FFFFFF"], ["ចំណេញ ខាត", C.plHead, "FFFFFF"]];
  groups.forEach(([label, fill, color], g) => {
    set(1, 6 + g * 2, mk(label, { bold: true, fill, color, align: "center"}));
    set(1, 7 + g * 2, blank(fill));
    span(1, 6 + g * 2, 1, 7 + g * 2);
  });
  set(1, 12, mk("Promotion / លុយថែម", { bold: true, fill: C.headBase, align: "center"}));
  set(2, 12, blank(C.headBase));
  span(1, 12, 2, 12);
  const subs: [string, string][] = [["USD", C.depSub], ["KHR", C.depSub], ["USD", C.wdSub], ["KHR", C.wdSub], ["USD", C.plSub], ["KHR", C.plSub]];
  subs.forEach(([label, fill], i) => set(2, 6 + i, mk(label, { bold: true, fill, align: "center" })));

  // ---- data rows ----
  let R = 3;
  for (let i = 0; i < input.rows.length; i++) {
    const r = input.rows[i];
    // manual លុយទឹក row → light yellow, matches the on-screen styling
    const isWater = r.account === "លុយទឹក";
    const rowFill = isWater ? "FFF2CC" : i % 2 === 1 ? C.alt : C.data;
    set(R, 0, mk(i + 1, { fill: rowFill, align: "center" }));
    set(R, 1, mk(fmtKhmerTime(r.firstTime), { fill: rowFill, align: "center" }));
    set(R, 2, mk(r.name || "", { fill: rowFill, align: "left" }));
    set(R, 3, mk(r.account, { bold: true, fill: rowFill, align: "left", ...(isWater ? {} : {}) }));
    set(R, 4, mk(r.bankIn, { fill: rowFill, align: "center" }));
    set(R, 5, mk(r.channels.join(", "), { fill: rowFill, align: "center" }));
    set(R, 6, pick(r.deposit.USD) == null ? blank(rowFill) : mk(r.deposit.USD as number, { fill: rowFill, numFmt: "#,##0.00" }));
    set(R, 7, pick(r.deposit.KHR) == null ? blank(rowFill) : mk(r.deposit.KHR as number, { fill: rowFill, numFmt: "#,##0\"៛\"" }));
    set(R, 8, pick(r.withdraw.USD) == null ? blank(rowFill) : mk(r.withdraw.USD as number, { fill: rowFill, numFmt: "#,##0.00" }));
    set(R, 9, pick(r.withdraw.KHR) == null ? blank(rowFill) : mk(r.withdraw.KHR as number, { fill: rowFill, numFmt: "#,##0\"៛\"" }));
    set(R, 10, pick(r.net.USD) == null ? blank(rowFill) : mk(r.net.USD as number, { fill: rowFill, numFmt: "#,##0.00" }));
    set(R, 11, pick(r.net.KHR) == null ? blank(rowFill) : mk(r.net.KHR as number, { fill: rowFill, numFmt: "#,##0\"៛\"" }));
    set(R, 12, r.promotion == null ? blank(rowFill) : mk(r.promotion, { fill: rowFill, numFmt: "#,##0\"៛\"" }));
    R++;
  }

  // ---- total row ----
  const tr = t ? {
    depUsd: totals.deposit?.USD ?? null, depKhr: totals.deposit?.KHR ?? null,
    wdUsd: totals.withdraw?.USD ?? null, wdKhr: totals.withdraw?.KHR ?? null,
    netUsd: totals.net?.USD ?? null, netKhr: totals.net?.KHR ?? null,
    promoKhr: t.promotion,
  } : null;
  set(R, 0, mk(totalLabel, { bold: true, fill: C.headBase, align: "right" }));
  for (let c = 1; c < 6; c++) set(R, c, blank(C.headBase));
  span(R, 0, R, 5);
  set(R, 6, tr && tr.depUsd != null ? mk(tr.depUsd, { bold: true, fill: "A9D18E", numFmt: "#,##0.00" }) : blank("A9D18E"));
  set(R, 7, tr && tr.depKhr != null ? mk(tr.depKhr, { bold: true, fill: "A9D18E", numFmt: "#,##0\"៛\"" }) : blank("A9D18E"));
  set(R, 8, tr && tr.wdUsd != null ? mk(tr.wdUsd, { bold: true, fill: "F4B4B4", numFmt: "#,##0.00" }) : blank("F4B4B4"));
  set(R, 9, tr && tr.wdKhr != null ? mk(tr.wdKhr, { bold: true, fill: "F4B4B4", numFmt: "#,##0\"៛\"" }) : blank("F4B4B4"));
  set(R, 10, tr && tr.netUsd != null ? mk(tr.netUsd, { bold: true, fill: "BDD7EE", numFmt: "#,##0.00" }) : blank("BDD7EE"));
  set(R, 11, tr && tr.netKhr != null ? mk(tr.netKhr, { bold: true, fill: "BDD7EE", numFmt: "#,##0\"៛\"" }) : blank("BDD7EE"));
  set(R, 12, tr && tr.promoKhr != null ? mk(tr.promoKhr, { bold: true, fill: C.headBase, numFmt: "#,##0\"៛\"" }) : blank(C.headBase));
  R += 1;

  // spacing row
  set(R, 0, blank(C.data));
  R += 1;

  // ---- verification section: three panels on one row ----
  const ver = input.verification && (input.verification.usd.length > 0 || input.verification.khr.length > 0 || (input.verification.bank ?? []).length > 0 || (input.verification.final ?? []).length > 0) ? input.verification : null;
  const finalRows = ver?.final ?? [];
  if (ver) {
    set(R, 0, mk("លទ្ធផលផ្ទៀងផ្ទាត់", { bold: true, size: 12, color: C.text, align: "left"}));
    for (let c = 1; c < 12; c++) set(R, c, blank("FFFFFF"));
    set(R, 12, mk(ver.savedAt ? `បានរក្សាទុក ${new Date(ver.savedAt).toLocaleString("en-US")}` : "", { color: C.text, align: "right", size: 9 }));
    span(R, 0, R, 11);
    R += 1;

    const panels = [
      { label: "USD ($)", head: C.vUsdHead, panel: C.vUsdPanel, lbl: C.vUsdLabel, border: C.vUsdBorder, c0: 0, c1: 3, rows: ver.usd },
      { label: "KHR (៛)", head: C.vKhrHead, panel: C.vKhrPanel, lbl: C.vKhrLabel, border: C.vKhrBorder, c0: 4, c1: 7, rows: ver.khr },
      { label: "Bank Balance", head: C.vBankHead, panel: C.vBankPanel, lbl: C.vBankLabel, border: C.vBankBorder, c0: 8, c1: 12, rows: [...(ver.bank ?? []), ...(ver.settle ?? [])] },
    ];
    for (const pn of panels) {
      set(R, pn.c0, mk(pn.label, { bold: true, fill: pn.head, color: "FFFFFF", align: "center" }));
      for (let c = pn.c0 + 1; c <= pn.c1; c++) set(R, c, blank(pn.head, pn.border));
      span(R, pn.c0, R, pn.c1);
    }
    R += 1;

    const statusColor = (label: string): string | undefined => {
      if (label.includes("ត្រឹមត្រូវ")) return C.green;
      if (label.includes("មិនត្រូវគ្នា")) return C.red;
      return C.pending;
    };
    const nRows = Math.max(panels[0].rows.length, panels[1].rows.length, panels[2].rows.length, 7);
    for (let i = 0; i < nRows; i++) {
      for (const pn of panels) {
        const row = pn.rows[i] as SheetPanelRow | undefined;
        const isFinal = row?.kind === "final";
        const isResult = row?.kind === "result";
        const isReport = row?.label === "លុយរបាយការណ៍";

        for (let c = pn.c0; c < pn.c1; c++) set(R, c, blank(pn.panel, pn.border));
        set(R, pn.c0, mk((row?.label ?? "") + (isResult && row?.statusLabel ? ` (${row.statusLabel})` : ""), {
          bold: !!isFinal || !!isResult, fill: row ? pn.lbl : pn.panel, align: "left", borderColor: pn.border,
        }));
        const valueColor = isResult ? statusColor(row?.statusLabel ?? "") : C.text;
        const valueFill = isFinal ? "A9D18E" : isReport ? "EAEDEF" : pn.c0 === 8 ? "FFFFFF" : pn.panel;
        set(R, pn.c1, mk(row?.value || "", { bold: !!isFinal, fill: valueFill, color: valueColor, align: "right", borderColor: pn.border }));
        span(R, pn.c0, R, pn.c1 - 1);
      }
      R++;
    }

    // ---- separate final-verification panel: លុយចំណេញ ខាត សរុប ----
    if (finalRows.length > 0) {
      set(R, 0, mk("ផ្ទៀងផ្ទាត់ចុងក្រោយ — លុយចំណេញ ខាត សរុប", { bold: true, size: 12, fill: C.finalHead, color: "FFFFFF", align: "center", borderColor: C.finalBorder }));
      for (let c = 1; c <= 12; c++) set(R, c, blank(C.finalHead, C.finalBorder));
      span(R, 0, R, 12);
      R += 1;
      for (const frow of finalRows) {
        const isFinal = frow.kind === "final";
        // negative values arrive signed ("−35,488៛") → red cell, white text
        const vTrim = (frow.value || "").trim();
        const neg = isFinal && (vTrim.startsWith("−") || vTrim.startsWith("("));
        for (let c = 0; c <= 12; c++) set(R, c, blank(C.finalPanel, C.finalBorder));
        set(R, 0, mk(frow.label, { bold: true, fill: C.finalLabel, align: "left", borderColor: C.finalBorder }));
        set(R, 12, mk(frow.value || "", { bold: !!isFinal, fill: neg ? "C00000" : isFinal ? "A9D08E" : C.finalPanel, color: neg ? "FFFFFF" : C.text, align: "right", borderColor: C.finalBorder }));
        span(R, 0, R, 11);
        span(R, 12, R, 12);
        R += 1;
      }
    }
  }

  // ---- column widths: spec base, widened to the formatted text of the TABLE
  // region only — title/metadata and verification cells are merged across
  // columns and must never inflate their anchor column's width ----
  const baseWidths = [6, 12, 20, 18, 12, 13, 14, 16, 14, 16, 14, 16, 18];
  const khmerW = (str: string): number => { let w = 0; for (const ch of str) w += /[\u1780-\u17FF]/.test(ch) ? 1.35 : 1; return w; };
  const contentMax: number[] = new Array(13).fill(0);
  const scanF = (r: number, c: number): void => {
    const cell = ws[XLSX.utils.encode_cell({ r, c })] as { v?: string | number } | undefined;
    if (!cell || cell.v == null) return;
    let len = khmerW(String(cell.v)) + 1.2;
    if (typeof cell.v === "number") {
      const intDigits = String(Math.round(Math.abs(cell.v))).length;
      const decimals = c % 2 === 0 ? 3 : 0;
      const seps = Math.floor(Math.max(0, intDigits - 1) / 3);
      const marker = c % 2 === 1 ? 1.3 : 0;
      len = intDigits + decimals + seps + marker + 1.2;
    }
    if (c === 0) len = Math.min(len, 5); // NO.
    if (c === 2) len = Math.min(len, 26); // Name compacts, long names clip
    if (len > contentMax[c]) contentMax[c] = len;
  };
  // headers + data + total only
  for (let c = 0; c < 13; c++) { scanF(1, c); scanF(2, c); }
  const dataRowsCount = input.rows.length;
  for (let r = 3; r < 3 + dataRowsCount; r++) for (let c = 0; c < 13; c++) scanF(r, c);
  for (let c = 0; c < 13; c++) scanF(3 + dataRowsCount, c); // total
  ws["!cols"] = baseWidths.map((base, c) => ({ wch: Math.round(Math.max(base, Math.min(contentMax[c], 34))) }));
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: R - 1, c: 12 } });

  // ---- row heights ----
  const heights = new Array(Math.max(R, 0)).fill(23) as number[];
  heights[0] = 34; heights[1] = 28; heights[2] = 23;
  for (let r = 0; r < R; r++) {
    const first = ws[XLSX.utils.encode_cell({ r, c: 0 })] as { v?: string | number } | undefined;
    const v = first?.v != null ? String(first.v) : "";
    if (v.startsWith("Total")) heights[r] = 29;
    else if (v.startsWith("លទ្ធផលផ្ទៀងផ្ទាត់")) heights[r] = 32;
    else if (v.startsWith("USD ($)") || v.startsWith("KHR (៛)") || v.startsWith("Bank Balance")) heights[r] = 30;
  }
  ws["!rows"] = heights.map((hpt) => ({ hpt, customHeight: 1 }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws as never, `Daily ${input.report.team}`.slice(0, 31));
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new Uint8Array(out as ArrayBuffer);
}

// ---------------------------------------------------------------------------
// Cash Back (account detail) workbook — same table chrome as the daily one:
// title row, single-level colored header, zebra rows, colored total, then the
// provider's own range summary (exactly as sent). Values are numeric Excel
// cells with per-currency number formats (no hand-formatted strings).
// ---------------------------------------------------------------------------

export interface CashBackSheetInput {
  report: {
    title: string;
    team: string;
    agentUsername: string;
    currency: string | null;
  };
  rows: {
    account: string;
    name: string | null;
    role: string;
    currency: string | null;
    betAmount: number | null;
    validAmount: number | null;
    amountWin: number | null;
    commission: number | null;
  }[];
  rangeLabel: string;
  totals: { betAmount: number | null; validAmount: number | null; amountWin: number | null; commission: number | null } | null;
  hasFilters?: boolean;
  providerTotals: Record<string, number | null> | null;
}

export async function buildCashBackWorkbook(input: CashBackSheetInput): Promise<Uint8Array> {
  const XLSXmod = await import("xlsx-js-style");
  const XLSX = (XLSXmod as unknown as { default: typeof XLSXmod }).default ?? XLSXmod;

  const COLS = 9;
  type XlCell = { v?: string | number; s?: Record<string, unknown> };
  const borderAll = (color: string) => { const b = { style: "thin", color: { rgb: color } }; return { top: b, bottom: b, left: b, right: b }; };
  const mk = (
    v: string | number,
    o?: { bold?: boolean; size?: number; color?: string; fill?: string; borderColor?: string; align?: "left" | "center" | "right"; numFmt?: string }
  ): XlCell => {
    const text = String(v);
    const style: Record<string, unknown> = {
      font: { name: isKhmer(text) ? "Khmer OS Siemreap" : "Calibri", sz: o?.size ?? 10, bold: !!o?.bold, ...(o?.color ? { color: { rgb: o.color } } : {}) },
      alignment: { horizontal: o?.align ?? "right", vertical: "center" },
      border: borderAll(o?.borderColor ?? C.border),
    };
    if (o?.fill) style.fill = { patternType: "solid", fgColor: { rgb: o.fill } };
    if (o?.numFmt) style.numFmt = o.numFmt;
    return { v, s: style } as XlCell;
  };
  const blank = (fill: string, borderColor?: string): XlCell => mk("", { fill, borderColor, align: "left" });

  // per-currency number format (KHR counts ៛, USD keeps 2 decimals)
  const cur = (input.report.currency || "").toUpperCase();
  const amountFmt = cur === "KHR" ? '#,##0"៛"' : "#,##0.00";
  // KHR amounts on screen are whole-number formatted; keep Excel consistent
  const fmt = (v: number | null | undefined, fill?: string, o?: { bold?: boolean }): XlCell =>
    v == null ? blank(fill ?? C.data) : mk(v, { fill: fill ?? C.data, numFmt: amountFmt, ...o });

  const ws = {
    "!cols": [], "!merges": [], "!rows": [],
    "!margins": [{ left: 0.4, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }],
  } as unknown as Record<string, unknown> & { "!cols": unknown[]; "!merges": unknown[]; "!rows": unknown[] };
  const set = (r: number, c: number, cell: XlCell) => { ws[XLSX.utils.encode_cell({ r, c })] = cell; };
  const span = (r0: number, c0: number, r1: number, c1: number) => { ws["!merges"].push({ s: { r: r0, c: c0 }, e: { r: r1, c: c1 } }); };

  // ---- title row ----
  const titleLeft = `${input.report.title} — ${input.report.team} / ${input.report.agentUsername}`;
  const titleRight = input.report.currency ? `${input.rangeLabel} (${input.report.currency})` : input.rangeLabel;
  const rowsSuffix = ` (${input.rows.length} accounts)`;
  set(0, 0, mk(`${titleLeft}${rowsSuffix}`, { bold: true, size: 14, align: "left" }));
  set(0, 5, mk(titleRight, { bold: true, size: 13, align: "center" }));
  span(0, 0, 0, 4);
  span(0, 5, 0, 8);

  // ---- header row ----
  const headCols: [string, string][] = [
    ["NO.", C.headBase], ["Account", C.headBase], ["Name", C.headBase], ["Role", C.headBase],
    ["Bet Amount", C.depSub], ["Valid Amount", C.plSub], ["Win Amount", C.wdSub], ["Commission", C.plSub],
  ];
  headCols.forEach(([label, fill], c) => set(1, c, mk(label, { bold: true, fill, align: c < 4 ? (c === 1 || c === 2 ? "left" : "center") : "center" })));

  // ---- data rows ----
  let R = 2;
  for (let i = 0; i < input.rows.length; i++) {
    const r = input.rows[i];
    const rowFill = i % 2 === 1 ? C.alt : C.data;
    set(R, 0, mk(i + 1, { fill: rowFill, align: "center" }));
    set(R, 1, mk(r.account, { bold: true, fill: rowFill, align: "left" }));
    set(R, 2, mk(r.name || "", { fill: rowFill, align: "left" }));
    set(R, 3, mk(r.role, { fill: rowFill, align: "center" }));
    set(R, 4, fmt(r.betAmount, rowFill));
    set(R, 5, fmt(r.validAmount, rowFill));
    set(R, 6, r.amountWin == null ? blank(rowFill) : mk(r.amountWin, { fill: rowFill, numFmt: amountFmt, ...(r.amountWin < 0 ? { color: C.red, bold: true } : {}) }));
    set(R, 7, fmt(r.commission, rowFill));
    R++;
  }

  // ---- total row (client sums — the rows actually exported) ----
  const totalLabel = `${input.hasFilters ? "Total (filtered)" : "Total"} — ${input.rows.length} accounts`;
  set(R, 0, mk(totalLabel, { bold: true, fill: C.headBase, align: "right" }));
  for (let c = 1; c < 4; c++) set(R, c, blank(C.headBase));
  span(R, 0, R, 3);
  set(R, 4, fmt(input.totals?.betAmount ?? null, "A9D18E", { bold: true }));
  set(R, 5, fmt(input.totals?.validAmount ?? null, "BDD7EE", { bold: true }));
  set(R, 6, input.totals?.amountWin == null ? blank("F4B4B4") : mk(input.totals.amountWin, { bold: true, fill: "F4B4B4", numFmt: amountFmt, ...(input.totals.amountWin < 0 ? { color: "FFFFFF" } : {}) }));
  set(R, 7, fmt(input.totals?.commission ?? null, "BDD7EE", { bold: true }));
  R += 1;

  // ---- provider summary (whole range, exactly as sent) ----
  const pt = input.providerTotals && Object.keys(input.providerTotals).length > 0 ? input.providerTotals : null;
  if (pt) {
    set(R, 0, blank(C.data)); R += 1;
    set(R, 0, mk("Provider summary (whole range, as sent)", { bold: true, size: 11, align: "left", fill: C.finalHead, color: "FFFFFF", borderColor: C.finalBorder }));
    for (let c = 1; c < COLS; c++) set(R, c, blank(C.finalHead, C.finalBorder));
    span(R, 0, R, COLS - 1);
    R += 1;
    for (const [k, v] of Object.entries(pt)) {
      const text = String(v ?? "");
      set(R, 0, mk(k, { bold: true, fill: C.finalLabel, align: "left", borderColor: C.finalBorder }));
      for (let c = 1; c < COLS - 1; c++) set(R, c, blank(C.finalPanel, C.finalBorder));
      set(R, COLS - 1, mk(typeof v === "number" ? v : text, {
        bold: true, fill: pt[k] != null && typeof v === "number" && v < 0 ? "C00000" : C.finalPanel,
        color: typeof v === "number" && v < 0 ? "FFFFFF" : C.text, numFmt: typeof v === "number" ? amountFmt : undefined, borderColor: C.finalBorder,
      }));
      span(R, 0, R, COLS - 2);
      span(R, COLS - 1, R, COLS - 1);
      R += 1;
    }
  }

  // ---- column widths (content-based like the daily builder) ----
  const baseWidths = [6, 15, 24, 10, 14, 16, 14, 16, 16];
  const khmerW2 = (str: string): number => { let w = 0; for (const ch of str) { const cp = ch.codePointAt(0) ?? 0; w += cp >= 0x1780 && cp <= 0x17ff ? 1.35 : 1; } return w; };
  const contentMax: number[] = new Array(COLS).fill(0);
  const scan = (r: number, c: number): void => {
    const cell = ws[XLSX.utils.encode_cell({ r, c })] as { v?: string | number } | undefined;
    if (!cell || cell.v == null) return;
    let len = khmerW2(String(cell.v)) + 1.2;
    if (typeof cell.v === "number") {
      const intDigits = String(Math.round(Math.abs(cell.v))).length;
      const decimals = cur === "KHR" ? 0 : 3;
      const seps = Math.floor(Math.max(0, intDigits - 1) / 3);
      len = intDigits + decimals + seps + 1.2;
    }
    if (c === 0) len = Math.min(len, 5);
    if (c === 2) len = Math.min(len, 30);
    if (len > contentMax[c]) contentMax[c] = len;
  };
  for (let r = 0; r < R; r++) for (let c = 0; c < COLS; c++) scan(r, c);
  ws["!cols"] = baseWidths.map((base, c) => ({ wch: Math.round(Math.max(base, Math.min(contentMax[c], 36))) }));
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: R - 1, c: COLS - 1 } });

  // ---- row heights ----
  const heights: number[] = new Array(R).fill(23);
  heights[0] = 32; heights[1] = 28;
  for (let r = 0; r < R; r++) {
    const first = ws[XLSX.utils.encode_cell({ r, c: 0 })] as { v?: string | number } | undefined;
    const v = first?.v != null ? String(first.v) : "";
    if (v.startsWith("Total")) heights[r] = 29;
    else if (v.startsWith("Provider summary")) heights[r] = 30;
  }
  ws["!rows"] = heights.map((hpt) => ({ hpt, customHeight: 1 }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws as never, `CashBack ${input.report.team}`.slice(0, 31));
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new Uint8Array(out as ArrayBuffer);
}

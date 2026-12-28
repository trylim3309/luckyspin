
const m = await import("xlsx-js-style");
const X: any = (m as any).default ?? m;

type XlCell = { v?: string | number; s?: Record<string, unknown> };
const C = { border: "D5DAD5", text: "17212B", data: "FFFFFF", alt: "FAFBFA",
  headBase: "C5DDB5", depHead: "548235", depSub: "A9D18E", wdHead: "C00000", wdSub: "F4B4B4",
  plHead: "2874A6", plSub: "BDD7EE",
  vUsdHead: "2563EB", vUsdPanel: "EAF3FC", vUsdLabel: "DCE9F5", vUsdBorder: "C6DDF5",
  vKhrHead: "368D39", vKhrPanel: "EAF5E7", vKhrLabel: "DEEDD5", vKhrBorder: "C5E3BC",
  vBankHead: "BA982E", vBankPanel: "F5F2E6", vBankLabel: "EDE7CF", vBankBorder: "E2D9B8",
  settleHead: "829674", finalGreen: "375623", green: "1E7B34", red: "C00000", pending: "9CA3AF" };
const borderAll = (color: string) => { const b = { style: "thin", color: { rgb: color } }; return { top: b, bottom: b, left: b, right: b }; };

const ws: any = { "!cols": [], "!merges": [], "!rows": [] };
const set = (r: number, c: number, cell: any) => { ws[X.utils.encode_cell({ r, c })] = cell; };
const span = (r0: number, c0: number, r1: number, c1: number) => { ws["!merges"].push({ s: { r: r0, c: c0 }, e: { r: r1, c: c1 } }); };
const mk = (v: any, o?: any): any => {
  const text = String(v ?? "");
  const style: any = { font: { name: /[\u1780-\u17FF]/.test(text) ? "K" : "C", sz: o?.size ?? 10, bold: !!o?.bold, ...(o?.color ? { color: { rgb: o.color } } : {}) }, alignment: { horizontal: o?.align ?? "right", vertical: "center" }, border: borderAll(o?.borderColor ?? C.border) };
  if (o?.fill) style.fill = { patternType: "solid", fgColor: { rgb: o.fill } };
  return { v: text, s: style };
};
const blank = (fill: string, borderColor?: string) => mk("", { fill, borderColor, align: "left" });

// fake report data rows + total
let R = 0;
set(0, 0, mk("របាយការណ៍ចំណូលប្រចាំថ្ងៃ — KING88 / AAXXALON (89 accounts)", { bold: true, size: 14, align: "left" }));
set(0, 7, mk("2026-12-28 00:00 → 2026-12-28 23:59", { bold: true, size: 13, align: "center" }));
span(0, 0, 0, 6); span(0, 7, 0, 12);
for (let i = 0; i < 4; i++) for (let c = 0; c < 13; c++) set(1, c, mk(`r${i}`, {}));
R = 2;
set(R, 0, mk("Total", { bold: true }));
R += 2;

const t = { deposit: { USD: null, KHR: 1423711 }, withdraw: { USD: null, KHR: 1268500 }, net: { USD: null, KHR: 155211 } };
const hasFilters = false;
const totalLabel = hasFilters ? "Total (filtered)" : "Total";
const report: any = { title: "របាយការណ៍ចំណូលប្រចាំថ្ងៃ", team: "KING88", agentUsername: "AAXXALON", rangeUsed: { start: "2026-12-28" } };
const verification: any = {
  usd: [
    { label: "លុយម៉ាស៉ីនបើក", value: "", kind: "input" },
    { label: "លុយម៉ាស៉ីនបិទ", value: "", kind: "input" },
    { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: "", kind: "value" },
    { label: "លុប្រូម៉ូសិន / លុយទឹក", value: "", kind: "input" },
    { label: "លុយរបាយការណ៍", value: "$155.21", kind: "value" },
    { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", value: "", kind: "final" },
    { label: "ផ្ទៀងផ្ទាត់", value: "", kind: "result", statusLabel: "រង់ចាំផ្ទៀងផ្ទាត់" },
  ],
  khr: [
    { label: "លុយម៉ាស៉ីនបើក", value: "100,000៛", kind: "input" },
    { label: "លុយម៉ាស៉ីនបិទ", value: "50,000៛", kind: "input" },
    { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: "50,000៛", kind: "value" },
    { label: "លុប្រូម៉ូសិន / លុយទឹក", value: "10,000៛", kind: "input" },
    { label: "លុយរបាយការណ៍", value: "155,211៛", kind: "value" },
    { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", value: "40,000៛", kind: "final" },
    { label: "ផ្ទៀងផ្ទាត់", value: "-115,211៛", kind: "result", statusLabel: "មិនត្រូវគ្នា" },
  ],
  bank: [
    { label: "ចំនួន USD", value: "$1,234.50", kind: "input" },
    { label: "ចំនួន KHR", value: "4,938,000៛", kind: "input" },
    { label: "Extra Balance", value: "25,000៛", kind: "input" },
  ],
  settle: [
    { label: "ចាញ់ / ឈ្នះ", value: "", kind: "input" },
    { label: "ចំនួន USD", value: "-200.00", kind: "input" },
    { label: "ចំនួន KHR", value: "-800,000៛", kind: "input" },
  ],
  savedAt: "2026-12-28T10:00:00.000Z",
};

  // ---- verification section (spacing row + heading + three panels) ----
  set(R, 0, blank(C.data));
  R += 1;

  const ver = verification;
  if (ver) {
    // heading + saved timestamp (right)
    set(R, 0, mk("លទ្ធផលផ្ទៀងផ្ទាត់", { bold: true, size: 12, fill: "FFFFFF", color: C.text, align: "left", khmer: true }));
    for (let c = 1; c < 12; c++) set(R, c, blank("FFFFFF"));
    set(R, 12, mk(ver.savedAt ? `បានរក្សាទុក ${new Date(ver.savedAt).toLocaleString("en-US")}` : "", { fill: "FFFFFF", color: C.text, align: "right", khmer: true, size: 9 }));
    span(R, 0, R, 11);
    R += 1;

    const panels = [
      { label: "USD ($)", head: C.vUsdHead, panel: C.vUsdPanel, lbl: C.vUsdLabel, border: C.vUsdBorder, c0: 0, c1: 3, rows: ver.usd },
      { label: "KHR (៛)", head: C.vKhrHead, panel: C.vKhrPanel, lbl: C.vKhrLabel, border: C.vKhrBorder, c0: 4, c1: 7, rows: ver.khr },
      { label: "Bank Balance", head: C.vBankHead, panel: C.vBankPanel, lbl: C.vBankLabel, border: C.vBankBorder, c0: 8, c1: 12, rows: ver.bank ?? [] },
    ];
    // panel header bands
    for (const pn of panels) {
      set(R, pn.c0, mk(pn.label, { bold: true, fill: pn.head, color: "FFFFFF", align: "center" }));
      for (let c = pn.c0 + 1; c <= pn.c1; c++) set(R, c, blank(pn.head, pn.border));
      span(R, pn.c0, R, pn.c1);
    }
    R += 1;

    const statusColor = (label?: string): string | undefined => {
      if (!label) return undefined;
      if (label.includes("ត្រឹមត្រូវ")) return C.green;
      if (label.includes("មិនត្រូវគ្នា")) return C.red;
      return C.pending;
    };
    const nRows = Math.max(panels[0].rows.length, panels[1].rows.length, panels[2].rows.length, 7);
    for (let i = 0; i < nRows; i++) {
      for (const pn of panels) {
        const row = pn.rows[i] as { label: string; value: string; kind: string; statusLabel?: string } | undefined;
        const isFinal = row?.kind === "final";
        const isResult = row?.kind === "result";
        const labelFill = row ? pn.lbl : pn.panel;
        const labelText = (row?.label ?? "") + (isResult && row?.statusLabel ? ` (${row.statusLabel})` : "");
        const labelColor = isFinal ? "FFFFFF" : undefined;
        for (let c = pn.c0; c < pn.c1; c++) set(R, c, blank(pn.panel, pn.border));
        set(R, pn.c0, mk(labelText, { bold: !!isFinal || !!isResult, fill: labelFill, color: labelColor, align: "left", khmer: !!labelText, borderColor: pn.border }));
        const color = isFinal ? "FFFFFF" : isResult ? statusColor(row?.statusLabel) : C.text;
        set(R, pn.c1, mk(row?.value || "", { bold: !!isFinal, fill: isFinal ? C.finalGreen : pn.c0 === 8 ? "FFFFFF" : row?.label === "លុយរបាយការណ៍" ? "EAEDEF" : pn.panel, color, align: "right", borderColor: pn.border, khmer: !!(row?.value || "").includes("៛") }));
        span(R, pn.c0, R, pn.c1 - 1);
      }
      R++;
    }
    // Settlement sub-band inside the Bank panel
    if ((ver.settle ?? []).length > 0) {
      set(R, 8, mk("ការទូទាត់ Settlement", { bold: true, fill: C.settleHead, color: "FFFFFF", align: "center", khmer: true }));
      for (let c = 9; c <= 12; c++) set(R, c, blank(C.settleHead, C.vBankBorder));
      span(R, 8, R, 12);
      R += 1;
      for (const rowS of ver.settle) {
        for (let c = 8; c <= 12; c++) set(R, c, blank("FFFFFF", C.vBankBorder));
        set(R, 8, mk(rowS.label, { fill: C.vBankLabel, align: "left", khmer: true, borderColor: C.vBankBorder }));
        set(R, 12, mk(rowS.value, { fill: "FFFFFF", align: "right", borderColor: C.vBankBorder, khmer: String(rowS.value).includes("៛") }));
        span(R, 8, R, 11);
        R++;
      }
    }
  }

  // ---- column widths
  const khmerWidth = (str: string): number => { let w = 0; for (const ch of str) w += /[\u1780-\u17FF]/.test(ch) ? 1.5 : 1; return w; };
  const baseWidths = [7, 13, 25, 22, 13, 15, 15, 17, 15, 17, 15, 17, 24];
  const contentMax = new Array(13).fill(0);
  const scan = (r: number, c: number, cell: { v?: string | number } | undefined) => {
    if (!cell || cell.v == null) return;
    const len = khmerWidth(String(cell.v)) + 2;
    if (len > contentMax[c]) contentMax[c] = len;
  };
  for (let r = 0; r < R; r++) for (let c = 0; c < 13; c++) scan(r, c, ws[X.utils.encode_cell({ r, c })] as { v?: string | number });

ws["!ref"] = X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: R - 1, c: 12 } });
const wb = X.utils.book_new();
X.utils.book_append_sheet(wb, ws, "T");
const buf = X.write(wb, { type: "buffer", bookType: "xlsx" });
const wb2 = X.read(buf);
const sh: any = wb2.Sheets.T;
const range = X.utils.decode_range(sh["!ref"]);
for (let r = range.s.r; r <= range.e.r; r++) {
  const cells: string[] = [];
  for (let c = 0; c <= 12; c++) {
    const cc = sh[X.utils.encode_cell({ r, c })];
    cells.push(cc?.v != null ? String(cc.v).slice(0, 14) : "·");
  }
  console.log(String(r).padStart(2), "|", cells.join("|"));
}
console.log("MERGES:", JSON.stringify(sh["!merges"]));
console.log("WIDTHS:", JSON.stringify(sh["!cols"]));

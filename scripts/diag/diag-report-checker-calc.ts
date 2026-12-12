// One-off verification of the Report Checker calculation engine (run with npx tsx).
import {
  parseToCents,
  sanitizeAmountInput,
  signedWinLostCents,
  computeFinalBalanceCents,
  getCheckingResult,
  formatCents,
  formatSignedCents,
  buildCheckingReport,
} from "../../src/features/admin/report-checker/calculation";

let failures = 0;
function expect(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    failures++;
    console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  } else {
    console.log(`ok   ${name}`);
  }
}

const calc = (oldB: string, type: "win" | "lost", amt: string, extra: string, newB = "") =>
  computeFinalBalanceCents({ oldBalance: oldB, winLostType: type, winLostAmount: amt, extraMoney: extra, newBalance: newB });

// Spec table
expect("1000 +250 +50 -> +130000", calc("1000", "win", "250", "50"), 130000);
expect("1000 -250 +50 -> +80000", calc("1000", "lost", "250", "50"), 80000);
expect("1000 -1500 +50 -> -45000", calc("1000", "lost", "1500", "50"), -45000);
expect("1000 -1000 0 -> 0", calc("1000", "lost", "1000", "0"), 0);
expect("0 0 0 -> 0 (empty strings)", calc("", "lost", "", ""), 0);
expect("500 -600 +100 -> 0", calc("500", "lost", "600", "100"), 0);
expect("500 +100 -700 -> -10000", calc("500", "win", "100", "-700"), -10000);
expect("100.50 -50.25 +10.25 -> 6050", calc("100.50", "lost", "50.25", "10.25"), 6050);
expect("0.1+0.2 style float safety: 0.10 -0.05 -> 5", calc("0.10", "lost", "0.05", ""), 5);
expect("10.005 -> 1000 (engine tolerant, UI blocks decimals)", calc("10.005", "win", "", ""), 1000);

// New Balance (លុយសល់ជាក់ស្តែង): Final = (old + winlost + extra) - new
expect("1000 -250 +50, new 800 -> 0 balanced", calc("1000", "lost", "250", "50", "800"), 0);
expect("1000 -250 +50, new 750 -> +50 shortage", calc("1000", "lost", "250", "50", "750"), 5000);
expect("1000 -250 +50, new 850 -> -50 surplus", calc("1000", "lost", "250", "50", "850"), -5000);
expect("empty new balance treated as zero", calc("1000", "lost", "250", "50", ""), 80000);
expect("new balance alone subtracts", calc("", "win", "", "", "1200"), -120000);

// Result conditions (exact business rules — do not reverse)
expect("balance>0 -> shortage បាត់លុយ", getCheckingResult(80000).label, "បាត់លុយ");
expect("balance<0 -> surplus លើសលុយ", getCheckingResult(-45000).label, "លើសលុយ");
expect("balance=0 -> balanced លុយត្រូវគ្នា", getCheckingResult(0).label, "លុយត្រូវគ្នា");
expect("shortage amount is absolute", getCheckingResult(80000).amountCents, 80000);
expect("surplus amount is absolute", getCheckingResult(-45000).amountCents, 45000);

// Double-negative prevention: typed minus is discarded
expect("typed -250 with ចាញ់ selected -> -250", signedWinLostCents("-250", "lost"), -25000);
expect("typed -250 with ឈ្នះ selected -> +250", signedWinLostCents("-250", "win"), 25000);
expect("switching type keeps sign logic", calc("0", "win", "250", ""), signedWinLostCents("250", "win"));

// Parsing / sanitization
expect("parse empty -> null", parseToCents(""), null);
expect("parse '-' -> null", parseToCents("-"), null);
expect("parse '12.50' -> 1250", parseToCents("12.50"), 1250);
expect("parse '.5' -> 50", parseToCents(".5"), 50);
expect("parse 'abc' -> null", parseToCents("abc"), null);
expect("parse '1.234' -> 123 (2dp cap)", parseToCents("1.234"), 123);
// Whole-riel sanitize: decimal fractions are dropped
expect("sanitize drops fraction '-12.5' -> '-12'", sanitizeAmountInput("-12.5"), "-12");
expect("sanitize whole digits stay intact", sanitizeAmountInput("1234"), "1234");
expect("sanitize pasted 'KHR 1, 234.56' -> '1234'", sanitizeAmountInput("KHR 1, 234.56៛"), "1234");
expect("sanitize sign-only '-'", sanitizeAmountInput("-"), "-");
expect("sanitize '1.2.3' -> '1'", sanitizeAmountInput("1.2.3"), "1");
expect("sanitize caps 12 integer digits", sanitizeAmountInput("9999999999999"), "999999999999");
expect("sanitize strips letters", sanitizeAmountInput("12a3"), "123");
expect("sanitize trailing dot '12.' -> '12'", sanitizeAmountInput("12."), "12");
expect("sanitize '+' -> ''", sanitizeAmountInput("+"), "");
expect("sanitize '500.5' -> '500'", sanitizeAmountInput("500.5"), "500");

// Formatting (whole riel, trailing ៛)
expect("format 100000 (KHR)", formatCents(100000), "1,000៛");
expect("sign positive (KHR)", formatSignedCents(80000), "+800៛");
expect("sign negative uses − (KHR)", formatSignedCents(-45000), "−450៛");
expect("zero shows no sign (no negative-zero, KHR)", formatSignedCents(-0), "0៛");
expect("format neg shows abs (KHR)", formatCents(-45000), "450៛");

// Report text
const report = buildCheckingReport(
  { oldBalance: "1000", winLostType: "lost", winLostAmount: "250", extraMoney: "50", newBalance: "800" },
  0
);
console.log("---- sample report ----\n" + report + "\n-----------------------");
expect("report includes new balance line", report.includes("លុយសល់ជាក់ស្តែង: 800៛"), true);
expect("report includes balanced result", report.includes("លុយត្រូវគ្នា: 0៛"), true);

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);

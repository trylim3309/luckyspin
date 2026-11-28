import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { computePriority, resultForPlayDate } from "@/lib/priority";
import * as XLSX from "xlsx";

// Bulk update of OldCustomer lastPlayDate from an uploaded file (admin).
// One column in the sheet must contain the Account ID, one the Last Play
// date. Everything else in the row is ignored. Priority is recomputed by the
// same single rule as inline edits (src/lib/priority.ts) and the result is
// derived from the same date (user rule):
//   stopped playing < 3 days  -> លេងធម្មតា (REGULAR_PLAYER)
//   stopped playing >= 3 days -> លេងវិញ (RETURNED_PLAYER)
// Every changed row is logged to the activity history.
//
// Accepted date formats: real Excel date cells, plain strings "YYYY-MM-DD",
// "DD/MM/YYYY". Excel serial numbers (e.g. 45123) are converted too.

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

// Parse a cell into a Date (UTC noon), or null when not a usable date.
function parseDateCell(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate(), 12));
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    // Excel serial date: days since 1899-12-30; serial 25569 = 1970-01-01
    return new Date(Math.round((value - 25569) * 24 * 60 * 60 * 1000));
  }
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (iso) {
    return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 12));
  }
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    return new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1], 12));
  }
  const fallback = new Date(s);
  return Number.isNaN(fallback.getTime()) ? null : new Date(Date.UTC(fallback.getFullYear(), fallback.getMonth(), fallback.getDate(), 12));
}

// Result from the stop-gap rule: days between the previous last play and
// this one (src/lib/priority.ts). <3 days = លេងធម្មតា, >=3 days = លេងវិញ.

export async function POST(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const fileName = file.name.toLowerCase();
    const selectedSheet = (formData.get("sheet") as string) || "";

    // Rows as 2D string/Date/number arrays
    let rows: unknown[][];
    if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
      const workbook = XLSX.read(new Uint8Array(bytes), { type: "array", cellDates: true });
      const sheet = selectedSheet || workbook.SheetNames[0];
      if (!workbook.SheetNames.includes(sheet)) {
        return NextResponse.json({ error: `Sheet "${sheet}" not found. Available: ${workbook.SheetNames.join(", ")}` }, { status: 400 });
      }
      rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheet], { header: 1, raw: true, defval: "" }) as unknown[][];
    } else {
      const content = new TextDecoder("utf-8").decode(bytes);
      rows = content.split(/\r?\n/).filter((l) => l.trim()).map((line) => line.split(",").map((v) => v.trim()));
    }

    if (rows.length < 2) {
      return NextResponse.json({ error: "File is empty or has no data rows" }, { status: 400 });
    }

    // Header detection: an account column and a last-play column
    const headers = rows[0].map((h) => String(h ?? "").trim().toLowerCase());
    const accountIdx = headers.findIndex((h) => h.includes("account") || h.includes("id") || h.includes("សំគាល់អាខោន"));
    const playIdx = headers.findIndex((h) => h.includes("last") || h.includes("play") || h.includes("ថ្ងៃលេង") || h.includes("លេងចុងក្រោយ"));
    if (accountIdx === -1) {
      return NextResponse.json({ error: "No Account ID column found. Headers: " + headers.join(", ") }, { status: 400 });
    }
    if (playIdx === -1) {
      return NextResponse.json({ error: "No Last Play column found. Headers: " + headers.join(", ") }, { status: 400 });
    }

    // Collect wanted updates: accountId -> date (later rows win)
    const wanted = new Map<string, Date>();
    const invalidRows: string[] = [];
    for (let i = 1; i < rows.length; i++) {
      const accountId = String(rows[i][accountIdx] ?? "").toUpperCase().trim();
      if (!accountId) continue;
      const date = parseDateCell(rows[i][playIdx]);
      if (!date) {
        invalidRows.push(accountId);
        continue;
      }
      wanted.set(accountId, date);
    }

    const existing = await prisma.oldCustomer.findMany({
      select: { id: true, accountId: true, lastPlayDate: true, name: true, team: true, callStatus: true, action: true, result: true, priority: true, remarks: true },
    });
    const byAccount = new Map(existing.map((c) => [c.accountId?.toUpperCase().trim(), c]));

    const toUpdate: { id: string; date: Date; result: "REGULAR_PLAYER" | "RETURNED_PLAYER" }[] = [];
    const notFound: string[] = [];
    const unchanged = { count: 0 };
    const skippedOlder: string[] = [];

    for (const [acct, date] of wanted) {
      const customer = byAccount.get(acct);
      if (!customer) {
        notFound.push(acct);
        continue;
      }
      const existingIso = customer.lastPlayDate ? new Date(customer.lastPlayDate).toISOString() : null;
      if (existingIso === date.toISOString()) {
        unchanged.count++;
        continue;
      }
      const oldDate = customer.lastPlayDate ? new Date(customer.lastPlayDate) : null;
      if (oldDate && date.getTime() < oldDate.getTime()) {
        // Sheet date older than what's already recorded — likely a stale
        // row; skip rather than downgrade the customer's last play info
        skippedOlder.push(acct);
        continue;
      }
      // Result from the stop-gap rule: days between the previous play and
      // this play. No previous date on record -> old customer coming back -> លេងវិញ.
      let result: "REGULAR_PLAYER" | "RETURNED_PLAYER";
      if (!oldDate) {
        result = "RETURNED_PLAYER";
      } else {
        result = resultForPlayDate(date, oldDate);
      }
      toUpdate.push({ id: customer.id, date, result });
    }

    const actor = session.fullName || session.name || "admin";
    let updated = 0;
    const results = { regular: 0, returned: 0 };
    // Chunked transactions keep memory/sizes sane for big sheets
    const chunk = 200;
    for (let i = 0; i < toUpdate.length; i += chunk) {
      const slice = toUpdate.slice(i, i + chunk);
      await prisma.$transaction([
        ...slice.map((u) =>
          prisma.oldCustomer.update({
            where: { id: u.id },
            data: {
              lastPlayDate: u.date,
              priority: computePriority(u.date),
              result: u.result,
            },
          })
        ),
        prisma.oldCustomerActivity.createMany({
          data: slice.map((u) => {
            // Snapshot is already known (found above) — reuse the fetched row
            const row = existing.find((c) => c.id === u.id)!;
            return {
              customerId: u.id,
              accountId: row.accountId,
              customerName: row.name,
              team: row.team,
              actor,
              changed: "lastPlayDate,result,priority",
              callStatus: row.callStatus,
              action: row.action,
              result: u.result,
              priority: computePriority(u.date),
              remarks: row.remarks,
            };
          }),
        }),
      ]);
      for (const u of slice) {
        if (u.result === "REGULAR_PLAYER") results.regular++;
        else results.returned++;
      }
      updated += slice.length;
    }

    return NextResponse.json({
      matched: wanted.size,
      updated,
      unchanged: unchanged.count,
      regular: results.regular,
      returned: results.returned,
      skippedOlderCount: skippedOlder.length,
      skippedOlder: skippedOlder.slice(0, 10),
      notFoundCount: notFound.length,
      notFound: notFound.slice(0, 30),
      invalidRows: invalidRows.slice(0, 10),
    });
  } catch (error) {
    console.error("Old Customers lastPlay import error:", error);
    return NextResponse.json({ error: "Failed to update last play dates" }, { status: 500 });
  }
}

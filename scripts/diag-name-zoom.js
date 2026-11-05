const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2.5 });
  await page.goto("http://localhost:3000/admin/users", { waitUntil: "networkidle2", timeout: 90000 });
  await new Promise(r => setTimeout(r, 2000));
  const cell = await page.$("table tbody tr:nth-child(2) td:nth-child(3)");
  if (cell) await cell.screenshot({ path: "/tmp/name-cell.png" });
  const info = await page.evaluate(() => {
    const td = document.querySelector("table tbody tr:nth-child(2) td:nth-child(3)");
    const span = td && td.querySelector("span");
    const cs = span && getComputedStyle(span);
    return cs ? { family: cs.fontFamily.slice(0, 60), size: cs.fontSize, lh: cs.lineHeight } : null;
  });
  console.log(JSON.stringify(info));
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

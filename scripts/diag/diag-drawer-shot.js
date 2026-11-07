const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto("http://localhost:3000/admin/users", { waitUntil: "networkidle2", timeout: 90000 });
  await new Promise(r => setTimeout(r, 1500));
  const btn = await page.evaluateHandle(() => Array.from(document.querySelectorAll("button")).find(b => (b.textContent || "").includes("Add Account")));
  if (btn) { await btn.asElement().click(); await new Promise(r => setTimeout(r, 900)); }
  await page.screenshot({ path: "/tmp/drawer.png" });
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

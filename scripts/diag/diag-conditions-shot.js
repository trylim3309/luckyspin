const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto("http://localhost:3000/admin/conditions", { waitUntil: "networkidle2", timeout: 60000 });
  await new Promise(r => setTimeout(r, 2000));
  const errs = []; page.on("pageerror", e => errs.push(e.message));
  await page.screenshot({ path: "/tmp/conditions-cards.png" });
  console.log("console errors:", errs.length);
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

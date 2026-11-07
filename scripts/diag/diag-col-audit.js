const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: "new", args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  await page.setViewport({ width: 1100, height: 700 });
  await page.goto("http://localhost:3000/admin/conditions", { waitUntil: "networkidle2", timeout: 60000 });
  await new Promise(r => setTimeout(r, 1500));
  const widths = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("table th, table td")).map(c => ({
      tag: c.tagName, col: Array.from(c.parentElement.children).indexOf(c),
      text: (c.textContent || "").trim().slice(0, 14),
      w: Math.round(c.getBoundingClientRect().width),
    })).filter(x => x.tag === "TH");
  });
  console.log(JSON.stringify(widths));
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

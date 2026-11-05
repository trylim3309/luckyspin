const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  for (const w of [1280, 768, 400]) {
    await page.setViewport({ width: w, height: 800 });
    await page.goto("http://localhost:3000/admin/customers/new", { waitUntil: "networkidle2", timeout: 90000 });
    await new Promise(r => setTimeout(r, 1800));
    const m = await page.evaluate(() => {
      const table = document.querySelector(".dt-scroll, table");
      // spreadsheet wrapper is the div with overflow-auto containing a table
      const sheet = Array.from(document.querySelectorAll("div")).find(d => {
        const st = getComputedStyle(d);
        return st.overflowX === "auto" && d.querySelector("table");
      });
      return {
        pageH: document.documentElement.scrollWidth > window.innerWidth + 2,
        sheetHScroll: sheet ? sheet.scrollWidth > sheet.clientWidth + 2 : null,
        toolbarWraps: !!document.querySelector("[class*='flex-wrap']"),
      };
    });
    console.log(`${w}px`, JSON.stringify(m));
    await page.screenshot({ path: `/tmp/resp-${w}.png` });
  }
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

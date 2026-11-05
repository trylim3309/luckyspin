const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  for (const route of ["/admin/conditions", "/admin/users"]) {
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://localhost:3000" + route, { waitUntil: "networkidle2", timeout: 60000 });
    await new Promise(r => setTimeout(r, 2000));
    const m = await page.evaluate(() => {
      const wrap = document.querySelector(".dt-scroll");
      const t = document.querySelector("table");
      return {
        rows: t ? t.querySelectorAll("tbody tr").length : 0,
        wrapScrollableV: wrap ? wrap.scrollHeight > wrap.clientHeight + 2 : null,
        wrapClientH: wrap ? wrap.clientHeight : 0,
        wrapScrollH: wrap ? wrap.scrollHeight : 0,
        pageScrollV: document.documentElement.scrollHeight > window.innerHeight + 2,
      };
    });
    console.log(route, JSON.stringify(m));
    await page.screenshot({ path: "/tmp/scroll-" + route.replace(/\W+/g, "-") + ".png" });
  }
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

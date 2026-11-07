// Screenshot + measure the actual rendered Conditions table (evidence, not guesses).
const puppeteer = require("puppeteer-core");

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();

  const session = Buffer.from(JSON.stringify({
    id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag",
    permissions: [], teams: ["KING88"],
  })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });

  const sizes = [[1600,1000],[1440,900],[1280,800],[1100,700],[900,700]];
  for (const [w, h] of sizes) {
    await page.setViewport({ width: w, height: h });
    await page.goto("http://localhost:3000/admin/conditions", { waitUntil: "networkidle2", timeout: 60000 });
    await new Promise(r => setTimeout(r, 1500));
    const m = await page.evaluate(() => {
      const t = document.querySelector("table");
      const wrap = t && t.parentElement;
      return {
        pageV: document.documentElement.scrollHeight > window.innerHeight + 2,
        pageH: document.documentElement.scrollWidth > window.innerWidth + 2,
        tableH: t ? t.querySelector("tbody").scrollHeight : 0,
        wrapScroll: wrap ? { sw: wrap.scrollWidth, cw: wrap.clientWidth, sh: wrap.scrollHeight, ch: wrap.clientHeight } : null,
        tableW: t ? t.scrollWidth : 0,
        avail: t ? t.clientWidth : 0,
      };
    });
    console.log(`${w}x${h}`, JSON.stringify(m));
  }
  await page.setViewport({ width: 1280, height: 800 });
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: "/tmp/conditions-1280.png" });
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
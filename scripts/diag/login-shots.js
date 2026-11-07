// One-off: screenshot the new split-screen login (desktop + mobile, 2 teams).
const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  for (const slug of ["king88", "sky24"]) {
    for (const [w, h, label] of [[390, 844, "mobile"], [1366, 860, "desktop"]]) {
      const page = await browser.newPage();
      await page.setViewport({ width: w, height: h });
      await page.goto(`http://localhost:3000/login/${slug}`, { waitUntil: "networkidle2", timeout: 90000 });
      await new Promise(r => setTimeout(r, 1600));
      await page.screenshot({ path: `/tmp/login-${slug}-${label}.png` });
      await page.close();
    }
  }
  await browser.close();
  console.log("login shots done");
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

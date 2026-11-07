// One-off: screenshot the lucky-spin play page (mobile + desktop).
const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  for (const [w, h, label] of [[390, 844, "mobile"], [900, 950, "desktop"]]) {
    const page = await browser.newPage();
    await page.setCookie({ name: "spin_session_token", value: "diag", domain: "localhost", path: "/" });
    await page.setCookie({ name: "spin_user_id", value: process.env.SKYUID, domain: "localhost", path: "/" });
    await page.setViewport({ width: w, height: h });
    await page.goto("http://localhost:3000/lucky-spin", { waitUntil: "networkidle2", timeout: 90000 });
    await new Promise(r => setTimeout(r, 2500));
    await page.screenshot({ path: `/tmp/luckyspin-${label}.png` });
    await page.close();
  }
  await browser.close();
  console.log("shots done (unauthenticated state — wheel page shows login redirect or error client-side)");
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

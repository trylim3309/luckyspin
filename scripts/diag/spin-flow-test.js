// One-off: real spin flow — click canvas, capture mid-spin and result popup.
const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  await page.setCookie({ name: "spin_session_token", value: "d", domain: "localhost", path: "/" });
  await page.setCookie({ name: "spin_user_id", value: process.env.TID, domain: "localhost", path: "/" });
  await page.setViewport({ width: 390, height: 844 });
  await page.goto("http://localhost:3000/lucky-spin", { waitUntil: "networkidle2", timeout: 90000 });
  await new Promise(r => setTimeout(r, 2500));
  // find and click the canvas (the wheel is the spin trigger)
  const clicked = await page.evaluate(() => {
    const c = document.querySelector("canvas");
    if (!c) return false;
    c.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return true;
  });
  console.log("canvas clicked:", clicked);
  await new Promise(r => setTimeout(r, 1800));
  await page.screenshot({ path: "/tmp/spin-mid.png" });
  await new Promise(r => setTimeout(r, 5200));
  await page.screenshot({ path: "/tmp/spin-result.png" });
  await browser.close();
  console.log("spin shots done");
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

// One-off: screenshot the redesigned game edit dialog (desktop + mobile).
const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "SUPER_ADMIN", name: "Diag", permissions: [], teams: ["KING88", "SKY24", "B88"] })).toString("base64");
  for (const [w, h, label] of [[390, 844, "mobile"], [1280, 900, "desktop"]]) {
    const page = await browser.newPage();
    await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
    await page.setViewport({ width: w, height: h });
    await page.goto("http://localhost:3000/admin/games", { waitUntil: "networkidle2", timeout: 90000 });
    await new Promise(r => setTimeout(r, 2000));
    // click the first game's edit (pencil) button
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button[title="Edit"]'));
      (btns[0] || btns[1])?.click();
    });
    await new Promise(r => setTimeout(r, 1200));
    await page.screenshot({ path: `/tmp/game-dialog-${label}.png` });
    await page.close();
  }
  await browser.close();
  console.log("dialog shots done");
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

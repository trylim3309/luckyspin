const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  for (const w of [1150, 1100, 1050, 1024, 1000, 900]) {
    await page.setViewport({ width: w, height: 800 });
    await page.goto("http://localhost:3000/admin/customers/old", { waitUntil: "networkidle2", timeout: 90000 });
    await new Promise(r => setTimeout(r, 1600));
    const m = await page.evaluate(() => {
      const card = Array.from(document.querySelectorAll("div")).find(d => typeof d.className === "string" && d.className.includes("rounded-2xl p-2.5"));
      return card ? {
        cardW: Math.round(card.getBoundingClientRect().width),
        cardScrollW: card.scrollWidth,
        overflows: card.scrollWidth > card.clientWidth + 2,
      } : null;
    });
    console.log(w, JSON.stringify(m));
  }
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

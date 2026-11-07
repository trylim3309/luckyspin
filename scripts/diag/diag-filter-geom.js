const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: "diag-admin", type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  await page.setViewport({ width: 768, height: 800 });
  await page.goto("http://localhost:3000/admin/customers/new", { waitUntil: "networkidle2", timeout: 90000 });
  await new Promise(r => setTimeout(r, 2000));
  const geom = await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll("div")).find(d => (d.className || "").includes("rounded-2xl") && d.querySelector("[data-slot='select-trigger'], [data-slot='select-trigger'], select"));
    return Array.from(document.querySelectorAll("[data-slot='select-trigger'], input[type='text']")).map(t => {
      const r = t.getBoundingClientRect();
      return { el: (t.textContent || t.placeholder || "input").trim().slice(0, 12) || t.tagName, x: Math.round(r.x), w: Math.round(r.width) };
    });
  });
  console.log(JSON.stringify(geom, null, 0));
  await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

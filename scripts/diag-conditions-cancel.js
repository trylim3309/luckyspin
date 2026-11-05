const puppeteer = require("puppeteer-core");
const ADMIN_ID = process.argv[2];
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: ADMIN_ID, type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88", "SKY24", "B88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  await page.setViewport({ width: 1300, height: 900 });
  const errs = [];
  page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 250)); });

  await page.goto("http://localhost:3000/admin/conditions", { waitUntil: "networkidle2", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 3000));

  const panelState = async () => page.evaluate(() => {
    const card = document.body.innerText;
    const hasEditor = card.includes("WIN COOLDOWN") || card.includes("Win cooldown");
    const hasCreateRules = card.includes("Create Rules");
    const hasNoOwn = card.includes("no own conditions yet");
    const inputs = [...document.querySelectorAll("input")].filter(i => i.type === "number").map(i => i.value);
    return { hasEditor, hasCreateRules, hasNoOwn, numberInputs: inputs };
  });

  const clickTab = async (n) => {
    const tabButtons = await page.$$("button");
    const tabs = [];
    for (const b of tabButtons) { const t = await b.evaluate(el => el.textContent || ""); if (t.includes("KING88") || t.includes("SKY24") || t.includes("B88")) tabs.push(b); }
    if (tabs[n]) await tabs[n].click();
    await new Promise((r) => setTimeout(r, 1200));
  };

  for (let i = 0; i < 4; i++) {
    await clickTab(i);
    const s = await panelState();
    console.log(`tab ${i}:`, JSON.stringify(s));
  }

  // Cancel behavior test: on tab 0, change a value, click Cancel, read values again
  await clickTab(0);
  await page.evaluate(() => {
    const inp = [...document.querySelectorAll("input")].filter(i => i.type === "number")[0];
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(inp, "99");
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await new Promise((r) => setTimeout(r, 500));
  const dirty = await panelState();
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Cancel");
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  const afterCancel = await panelState();
  console.log("dirty after edit:", JSON.stringify(dirty.numberInputs));
  console.log("after cancel:    ", JSON.stringify(afterCancel.numberInputs));
  await page.screenshot({ path: "/tmp/conditions-diag2.png" });
  console.log("js errors:", errs.length ? errs.slice(0, 6) : "none");
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });

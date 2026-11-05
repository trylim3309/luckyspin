const puppeteer = require("puppeteer-core");
const ADMIN_ID = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage();
  const session = Buffer.from(JSON.stringify({ id: ADMIN_ID, type: "admin", role: "ADMIN", name: "Diag", fullName: "Diag", permissions: [], teams: ["KING88", "SKY24", "B88"] })).toString("base64");
  await page.setCookie({ name: "admin_session", value: session, domain: "localhost", path: "/" });
  await page.setViewport({ width: 1300, height: 950 });
  const errs = [];
  page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 250)); });

  await page.goto("http://localhost:3000/admin/conditions", { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);

  const state = () => page.evaluate(() => {
    const text = document.body.innerText;
    const nums = [...document.querySelectorAll("input")].filter(i => i.type === "number").map(i => i.value);
    return {
      editorShown: text.includes("Total Spins") || text.includes("Spins per day"),
      createRulesShown: text.includes("Create Rules"),
      unsavedPill: text.includes("Unsaved changes"),
      nums,
      header: (text.match(/(Puzzl|Spins|Slot|Lucky Spin)[^\n]*•[^\n]*/) || [""], (document.querySelector("h2") || {}).textContent || ""),
    };
  });

  const clickTab = async (n) => {
    await page.evaluate((n) => {
      const tabs = [...document.querySelectorAll("button")].filter(b => /KING88|SKY24|B88/.test(b.textContent || ""));
      if (tabs[n]) tabs[n].click();
    }, n);
    await sleep(1000);
  };

  const s0 = await state();
  console.log("initial:", JSON.stringify({ editor: s0.editorShown, create: s0.createRulesShown, unsaved: s0.unsavedPill, nums: s0.nums }));

  // 1. Dirty flag + Cancel behavior
  await page.evaluate(() => {
    const inp = [...document.querySelectorAll("input")].filter(i => i.type === "number")[0];
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(inp, "77");
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await sleep(400);
  const dirty = await state();
  console.log("after edit 77:", JSON.stringify({ unsaved: dirty.unsavedPill, nums: dirty.nums }));

  await page.evaluate(() => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Cancel")?.click());
  await sleep(600);
  const canceled = await state();
  console.log("after cancel:", JSON.stringify({ unsaved: canceled.unsavedPill, nums: canceled.nums }));

  // 2. Save behavior (set 6 spins, save, verify)
  await page.evaluate(() => {
    const inp = [...document.querySelectorAll("input")].filter(i => i.type === "number")[0];
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(inp, "6");
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.evaluate(() => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Save Changes")?.click());
  await sleep(1500);
  const saved = await state();
  console.log("after save:", JSON.stringify({ unsaved: saved.unsavedPill, nums: saved.nums }));

  await page.screenshot({ path: "/tmp/conditions-final2.png" });
  console.log("js errors:", errs.length ? errs.slice(0, 6) : "none");
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });

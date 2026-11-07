// One-off: screenshot the redesigned games hub (desktop + mobile).
const puppeteer = require("puppeteer-core");
(async () => {
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  const team = process.argv[2] || "KING88";
  const user = await prisma.user.findFirst({ where: { team } });
  await prisma.$disconnect();
  if (!user) throw new Error("no user for " + team);
  const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  for (const [w, h, label] of [[390, 844, "mobile"], [1280, 860, "desktop"]]) {
    const page = await browser.newPage();
    await page.setCookie({ name: "spin_user_id", value: user.id, domain: "localhost", path: "/" });
    await page.setCookie({ name: "spin_session_token", value: "stub", domain: "localhost", path: "/" });
    await page.setViewport({ width: w, height: h });
    await page.goto("http://localhost:3000/games", { waitUntil: "networkidle2", timeout: 90000 });
    await new Promise(r => setTimeout(r, 2500));
    await page.screenshot({ path: `/tmp/games-${team}-${label}.png` });
    await page.close();
  }
  await browser.close();
  console.log("shots done for", team);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });

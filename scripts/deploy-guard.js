#!/usr/bin/env node
// npm run deploy -> guarded production deploy
// Refuses to run from anywhere but the repo root (the wrong-cwd deploy trap).

const { spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const rootGuess = path.dirname(path.dirname(__filename));
const cwd = process.cwd();

const realRoot = spawnSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).stdout.trim();

if (fs.realpathSync(cwd) !== fs.realpathSync(rootGuess) || realRoot !== fs.realpathSync(rootGuess)) {
  console.error("✗ ABORTED: deploy must run from the repo root.");
  console.error(`  You are in: ${cwd}`);
  console.error(`  Go to:      ${rootGuess}  and run \`npm run deploy\` again.`);
  process.exit(1);
}

console.log(`✓ repo root confirmed: ${rootGuess}`);

// ---------------------------------------------------------------------------
// Pre-deploy build-safety checks (added 2026-12-28 after repeated remote
// type-check failures: a diag script imported src with absolute local paths,
// which only breaks on Vercel where /Users/... does not exist).
// ---------------------------------------------------------------------------

// 1) No file that the production typecheck compiles (tsconfig include set)
//    may contain an absolute local path.
function collectTargets(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "tele" || entry.name === "scripts" || entry.name === ".git") continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) collectTargets(p, out);
    else if (/\.(ts|tsx|mts|cts|mjs)$/.test(entry.name)) out.push(p);
  }
  return out;
}
const offenders = [];
for (const file of collectTargets(rootGuess, [])) {
  const text = fs.readFileSync(file, "utf8");
  if (text.includes("/Users/lim/") || text.includes("/Users/" + process.env.USER + "/")) {
    offenders.push(path.relative(rootGuess, file));
  }
}
if (offenders.length > 0) {
  console.error("✗ ABORTED: absolute local paths found (they break the Vercel build):");
  for (const o of offenders) console.error(`  - ${o}  → replace with relative imports or run via tsx from repo root`);
  process.exit(1);
}
console.log("✓ no absolute local paths in typechecked sources");
fs.rmSync(path.join(rootGuess, "tsconfig.tsbuildinfo"), { force: true });

// ---------------------------------------------------------------------------

// Forward any extra args (e.g. --force) on top of the production defaults.
const extraArgs = process.argv.slice(2);
const result = spawnSync("vercel", ["--prod", "--force", ...extraArgs], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);

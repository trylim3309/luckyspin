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

// Forward any extra args (e.g. --force) on top of the production defaults.
const extraArgs = process.argv.slice(2);
const result = spawnSync("vercel", ["--prod", "--force", ...extraArgs], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);

// Deploy wrapper: stamps the current git commit into the build and the functions.
// Usage: node scripts/deploy.mjs [--prod] [--dry-run] [...extra vercel args]
// The Vercel CLI ships the local filesystem, so a dirty tree is marked "-dirty".
import { execFileSync, spawnSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const passthrough = args.filter((a) => a !== "--dry-run");

const commit = git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain") ? "-dirty" : "");

const cmd = ["vercel", ...passthrough, "--build-env", `APP_COMMIT=${commit}`, "--env", `APP_COMMIT=${commit}`];

if (dryRun) {
  console.log("[dry-run] npx " + cmd.join(" "));
  process.exit(0);
}

console.log(`Deploying commit ${commit}`);
// npx is a .cmd on Windows, so it needs a shell; pass one quoted string because
// Node deprecates an args array combined with shell: true (DEP0190).
const line = ["npx", ...cmd].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");
const res = spawnSync(line, { stdio: "inherit", shell: true });
process.exit(res.status ?? 1);

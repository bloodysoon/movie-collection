// Builds the installer and publishes it on GitHub Releases, where installed
// copies of the app look for updates. Raise "version" in package.json first and
// describe the changes in build/release-notes.md.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const { version, build } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const { owner, repo } = build.publish;

/** The token git already uses to push, unless GH_TOKEN is set. */
function token() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  const answer = execFileSync("git", ["credential", "fill"], { input: "protocol=https\nhost=github.com\n\n", encoding: "utf8" });
  return answer.match(/^password=(.+)$/m)?.[1];
}

const GH_TOKEN = token();
if (!GH_TOKEN) throw new Error("No GitHub token. Sign in with git or set GH_TOKEN.");

const found = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/v${version}`, {
  headers: { authorization: `Bearer ${GH_TOKEN}`, "user-agent": "release-script" },
});
if (found.ok) throw new Error(`Version ${version} is already published. Raise "version" in package.json.`);
if (found.status !== 404) throw new Error(`GitHub answered ${found.status}.`);

for (const command of ["vite build", "electron-builder --win --publish always"]) {
  const { status } = spawnSync(`npx ${command}`, { cwd: root, shell: true, stdio: "inherit", env: { ...process.env, GH_TOKEN } });
  if (status !== 0) process.exit(status ?? 1);
}
console.log(`\nVersion ${version} is live: https://github.com/${owner}/${repo}/releases/tag/v${version}`);

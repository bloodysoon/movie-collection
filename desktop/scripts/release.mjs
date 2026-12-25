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

const api = `https://api.github.com/repos/${owner}/${repo}/releases`;
const tag = `v${version}`;

async function github(method, url, body) {
  const answer = await fetch(url, {
    method, body: body && JSON.stringify(body),
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "release-script" },
  });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${method} ${url}`);
  return answer.json();
}

const existing = (await github("GET", api)).filter((release) => release.tag_name === tag);
if (existing.some((release) => !release.draft)) throw new Error(`Version ${version} is already published. Raise "version" in package.json.`);
if (existing.length > 1) throw new Error(`There are ${existing.length} drafts of ${version} on GitHub. Delete all but one and try again.`);

// The draft comes first: electron-builder uploads files in parallel, and without
// one each upload creates a release of its own. Nobody sees it until it is complete.
const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const draft = existing[0] ?? await github("POST", api, {
  tag_name: tag, name: version, target_commitish: commit, draft: true, body: readFileSync(path.join(root, "build/release-notes.md"), "utf8"),
});

for (const command of ["vite build", "electron-builder --win --publish always"]) {
  const { status } = spawnSync(`npx ${command}`, { cwd: root, shell: true, stdio: "inherit", env: { ...process.env, GH_TOKEN } });
  if (status !== 0) process.exit(status ?? 1);
}

const { assets } = await github("GET", `${api}/${draft.id}`);
const setup = `Movie-Collection-Setup-${version}.exe`;
const missing = ["latest.yml", setup, `${setup}.blockmap`].filter((name) => !assets.some((asset) => asset.name === name && asset.state === "uploaded"));
if (missing.length) throw new Error(`Not published: ${missing.join(", ")} did not reach GitHub. Run this again.`);

await github("PATCH", `${api}/${draft.id}`, { draft: false, make_latest: "true" });
console.log(`\nVersion ${version} is live: https://github.com/${owner}/${repo}/releases/tag/${tag}`);

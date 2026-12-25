// Electron's own installer needs Node 22+ (it require()s an ES module).
// This does the same job from ESM, so the project also installs on Node 20.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve("electron/package.json"));
const { version } = require("electron/package.json");
const dist = path.join(root, "dist");
const exe = process.platform === "win32" ? "electron.exe" : "electron";

const installed =
  fs.existsSync(path.join(dist, exe)) &&
  fs.existsSync(path.join(dist, "version")) &&
  fs.readFileSync(path.join(dist, "version"), "utf8").replace(/^v/, "").trim() === version;

if (!installed) {
  const { downloadArtifact } = await import("@electron/get");
  const zip = await downloadArtifact({
    version,
    artifactName: "electron",
    platform: process.platform,
    arch: process.arch,
    checksums: require("electron/checksums.json"),
  });
  fs.mkdirSync(dist, { recursive: true });
  // bsdtar ships with Windows 10+ and reads zip archives.
  const tar = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
  execFileSync(tar, ["-xf", zip, "-C", dist]);
  fs.writeFileSync(path.join(root, "path.txt"), exe);
  console.log(`Electron ${version} ready`);
}

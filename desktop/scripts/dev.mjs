import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "vite";

const server = await createServer();
await server.listen();
const electron = createRequire(import.meta.url)("electron");
spawn(electron, ["."], { stdio: "inherit", env: { ...process.env, MC_DEV_URL: server.resolvedUrls.local[0] } })
  .on("exit", async (code) => { await server.close(); process.exit(code ?? 0); });

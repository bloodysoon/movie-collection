import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

const root = import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const repo = path.join(root, "..");

/** Lets the page talk only to this app's own backends. */
function contentSecurityPolicy(supabaseUrl: string): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => {
      const { origin } = new URL(supabaseUrl);
      const policy = [
        "default-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:",
        "img-src 'self' https: data:",
        `connect-src 'self' ${origin} ${origin.replace(/^http/, "ws")} https://www.omdbapi.com`,
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join("; ");
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" }];
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repo, "NEXT_PUBLIC_");
  for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_OMDB_API_KEY"]) {
    if (!env[key]) throw new Error(`${key} is missing. Add it to .env.local in the repository root.`);
  }
  // Share links always open on the website.
  const siteUrl = env.NEXT_PUBLIC_APP_URL || "https://movie-collection-mu-sooty.vercel.app";

  return {
    root,
    base: "./",
    plugins: [react(), contentSecurityPolicy(env.NEXT_PUBLIC_SUPABASE_URL)],
    resolve: {
      alias: {
        // The shared code reads and writes the library on this computer.
        "@/lib/supabase": path.join(root, "src/lib/supabase.ts"),
        "@": path.join(repo, "src"), "~": path.join(root, "src"),
      },
      // Files shared with the website must use this package's copies.
      dedupe: ["react", "react-dom", "@supabase/supabase-js"],
    },
    define: {
      "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(env.NEXT_PUBLIC_SUPABASE_URL),
      "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify(env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      "process.env.NEXT_PUBLIC_OMDB_API_KEY": JSON.stringify(env.NEXT_PUBLIC_OMDB_API_KEY),
      "process.env.NEXT_PUBLIC_APP_URL": JSON.stringify(siteUrl.replace(/\/$/, "")),
    },
    build: { outDir: process.env.MC_DIST || "dist", emptyOutDir: true, target: "esnext", chunkSizeWarningLimit: 1500 },
    server: { port: 5199, strictPort: true, fs: { allow: [repo] } },
  };
});

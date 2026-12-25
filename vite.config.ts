import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

const PUBLIC_PRECACHE = ["/manifest.webmanifest", "/icons/icon-192.png", "/brand/mark-light.png", "/brand/mark-dark.png"];

// Emits /sw.js from pwa/sw.js with the list of built files to store for offline
// use. The version is a hash of the page, whose asset URLs are hashed
// themselves, so any change to the app installs a new worker.
function serviceWorker(): Plugin {
  return {
    name: "grocery-service-worker",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const template = readFileSync(path.resolve(__dirname, "pwa/sw.js"), "utf8");
        const files = Object.keys(bundle).filter((f) => f.startsWith("assets/")).sort();
        const page = bundle["index.html"];
        if (!page || page.type !== "asset") this.error("index.html missing from the bundle");
        const version = createHash("sha256")
          .update(template + files.join() + String(page.source))
          // public/ files are precached under fixed names, so their bytes go into the
          // version too: a redrawn logo must replace the copy installed phones cached.
          .update(Buffer.concat(PUBLIC_PRECACHE.map((f) => readFileSync(path.resolve(__dirname, "public" + f)))))
          .digest("hex")
          .slice(0, 12);
        const precache = [
          "/",
          ...PUBLIC_PRECACHE,
          ...files.map((f) => `/${f}`),
        ];
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: template
            .replace("__SW_VERSION__", version)
            .replace("__SW_PRECACHE__", JSON.stringify(precache)),
        });
      },
    },
  };
}

export default defineConfig({
  // @preact/preset-vite already aliases react / react-dom / react/jsx-runtime
  // to preact/compat, which is what lets shadcn + Radix run on Preact.
  plugins: [preact(), tailwindcss(), serviceWorker()],
  // Commit stamped by scripts/deploy.mjs (--build-env APP_COMMIT); "dev" otherwise.
  // __APP_BUILD_TIME__: when this bundle was built, shown beside it in Ayarlar.
  define: {
    __APP_COMMIT__: JSON.stringify(process.env.APP_COMMIT || "dev"),
    __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  server: {
    // Lets the ngrok tunnel (mobile testing, see docs/ if this sticks around)
    // reach the dev server — Vite blocks unrecognized Host headers by default.
    allowedHosts: ["unframed-kindness-selection.ngrok-free.dev"],
  },
});

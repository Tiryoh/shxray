import { defineConfig } from "astro/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const siteDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(siteDir, "..");
const siteAnchor = path.join(siteDir, "package.json");

function resolveShSyntaxFromSite() {
  return {
    name: "resolve-sh-syntax-from-site",
    enforce: "pre",
    resolveId(source, importer, options) {
      if (source !== "sh-syntax") return null;
      if (importer && importer.startsWith(siteDir)) return null;
      return this.resolve(source, siteAnchor, { ...options, skipSelf: true });
    },
  };
}

export default defineConfig({
  site: "https://shxray.tiryoh.com",
  output: "static",
  build: {
    assets: "_assets",
  },
  vite: {
    plugins: [resolveShSyntaxFromSite()],
    resolve: {
      alias: {
        "@shxray/analyze": path.resolve(repoRoot, "src/analyze/mod.ts"),
        "@shxray/escape": path.resolve(repoRoot, "src/render/escape.ts"),
      },
    },
    server: {
      fs: {
        allow: [repoRoot],
      },
    },
    worker: {
      format: "es",
      plugins: () => [resolveShSyntaxFromSite()],
    },
    optimizeDeps: {
      exclude: ["sh-syntax"],
    },
  },
});

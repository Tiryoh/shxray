import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(testsDir, "..");
const repoRoot = path.resolve(siteDir, "..");

const ALIASES = new Map([
  ["@shxray/escape", pathToFileURL(path.resolve(repoRoot, "src/render/escape.ts")).href],
  ["@shxray/analyze", pathToFileURL(path.resolve(repoRoot, "src/analyze/mod.ts")).href],
]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const aliased = ALIASES.get(specifier);
    if (aliased) {
      return { url: aliased, shortCircuit: true };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, `${specifier}.ts`);
      if (existsSync(tsCandidate)) {
        return { url: pathToFileURL(tsCandidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

// Checks that every package the code imports resolves from this worktree's own node_modules.
// Why: a job worktree sits inside the owner's copy (.claude/worktrees/<slug>), and Node, Vite and
// TypeScript look up parent folders for packages, so a dependency the job dropped could still be
// found in the owner's node_modules and pass here, then fail on Vercel. Part of gate.sh.
// Usage: node harness/verify/own-deps.mjs   Exit 0 when every imported package is installed here.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pnpmSpec } from "../pnpm.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = execFileSync("git", ["-C", here, "rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const own = path.join(app, "node_modules");
if (!existsSync(own) || !statSync(own).isDirectory()) {
  console.log(`own-deps: ${app} has no node_modules of its own; run: npx -y ${pnpmSpec(app) ?? "pnpm@<version in package.json>"} install --frozen-lockfile`);
  process.exit(1);
}

const files = execFileSync("git", ["-C", app, "ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs|css)$/.test(f) && existsSync(path.join(app, f)));
const patterns = [
  /^\s*(?:import|export)\b[^;'"`]*?\bfrom\s*(["'])([^"'\n]+)\1/gm, // import x from <pkg>, export * from <pkg>
  /^\s*@?import\s*(["'])([^"'\n]+)\1/gm, // import <pkg> (side effects), CSS @import <pkg>
  /\bimport\(\s*(["'])([^"'\n]+)\1\s*\)/g, // dynamic import(<pkg>)
];
const builtins = new Set(builtinModules);
const missing = new Map();
for (const f of files) {
  // Import-like text inside comments or template strings is not an import: blank those out first
  // (roughly: a stray backtick in a regex can hide a little code, never invent an import).
  const text = readFileSync(path.join(app, f), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g, "``")
    .replace(/^\s*\/\/.*$/gm, "");
  for (const re of patterns) {
    for (const [, , spec] of text.matchAll(re)) {
      if (/^[./~]|^@\/|:/.test(spec)) continue; // relative, absolute, the @/ alias, node:/virtual:/URLs
      const name = spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
      if (builtins.has(name) || !/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/.test(name)) continue;
      if (!existsSync(path.join(own, name)) && !missing.has(name)) missing.set(name, f);
    }
  }
}
if (missing.size) {
  for (const [name, f] of missing) console.log(`own-deps: '${name}' (imported in ${f}) is not in this worktree's node_modules`);
  console.log("own-deps: add it to package.json and install here, or drop the import (outside packages don't exist on Vercel)");
  process.exit(1);
}
console.log(`own-deps: every imported package is installed in ${own}`);

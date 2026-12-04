#!/usr/bin/env node
// The pnpm a checkout pins: its package.json `packageManager` ("pnpm@<version>"), so no script or
// doc names a version. Scripts run it as `npx -y <that spec> …`; the global pnpm may be another major.
// Usage: node harness/pnpm.mjs [dir]   prints the spec for dir's package.json (default: the checkout
//        this script lives in); exits 1 when there is none. Node: import { pnpmSpec } from "./pnpm.mjs".
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** "pnpm@<version>" from `dir`/package.json's packageManager, or null when it has none. */
export function pnpmSpec(dir) {
  try {
    const pm = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).packageManager;
    return /^pnpm@[0-9A-Za-z.+-]+$/.test(pm ?? "") ? pm.split("+")[0] : null; // drop a "+sha…" hash
  } catch {
    return null;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ??
    execFileSync("git", ["-C", path.dirname(fileURLToPath(import.meta.url)), "rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const spec = pnpmSpec(dir);
  if (!spec) { console.error(`pnpm: ${dir}/package.json declares no "packageManager": "pnpm@<version>"`); process.exit(1); }
  console.log(spec);
}

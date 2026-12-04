import { readFileSync } from "node:fs";
// Lists every test (it/test/describe) and golden file added or removed on this worktree's branch
// since it left origin/main, with line counts, so the inspector can judge each against
// harness/TESTING.md. Usage: node harness/verify/test-report.mjs
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = execFileSync("git", ["-C", here, "rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const git = (...args) => execFileSync("git", ["-C", app, ...args], { encoding: "utf8" });
// origin/main, or the local main when there is no origin/main (e.g. a clone that never fetched).
const mainRef = (() => {
  try { git("rev-parse", "--verify", "-q", "origin/main"); return "origin/main"; } catch { return "main"; }
})();
const base = git("merge-base", mainRef, "HEAD").trim();
const scope = ["--", "*.test.ts", "*.test.tsx", "*golden*"];

// Committed and uncommitted changes against the branch point.
const numstat = git("diff", "--numstat", base, ...scope).trim();
const diff = git("diff", "-U0", base, ...scope);

let added = 0, removed = 0;
console.log("Test files changed (+added −removed):");
for (const line of numstat ? numstat.split("\n") : []) {
  const [a, r, f] = line.split("\t");
  added += Number(a) || 0; removed += Number(r) || 0;
  console.log(`  +${a} −${r}  ${f}`);
}
const untracked = git("ls-files", "--others", "--exclude-standard").split("\n").filter((f) => /\.test\.tsx?$|golden/.test(f));
for (const f of untracked) console.log(`  (new, untracked)  ${f}`);
console.log(`Total: +${added} −${removed} lines\n`);

const title = /\b(describe|it|test)(?:\.each\([^)]*\))?\(\s*(["'`])(.*?)\2/;
const changes = { "+": [], "-": [] };
let file = "";
for (const line of diff.split("\n")) {
  if (line.startsWith("+++ ")) { file = line.slice(6); continue; }
  if (line.startsWith("--- ")) continue;
  const sign = line[0];
  if (sign !== "+" && sign !== "-") continue;
  const m = line.match(title);
  if (m) changes[sign].push(`${m[1]} "${m[3]}"  (${file})`);
}
// Untracked new test files count as wholly added.
for (const f of untracked) {
  for (const line of readFileSync(path.join(app, f), "utf8").split("\n")) {
    const m = line.match(title);
    if (m) changes["+"].push(`${m[1]} "${m[3]}"  (${f}, untracked)`);
  }
}
console.log(`Tests added (${changes["+"].length}):`);
for (const t of changes["+"]) console.log(`  + ${t}`);
console.log(`Tests removed (${changes["-"].length}):`);
for (const t of changes["-"]) console.log(`  − ${t}`);

// Is the built website byte-for-byte identical to origin/main's? smoke.mjs asks this first and
// skips the smoke suite when it is (the owner's rule, 2026-12-09).
// How: build this worktree and origin/main the way Vercel does (`vite build`, once as a production
// deploy and once as a preview deploy, which also holds the rework lab) and compare a SHA-256 of
// every file in each build output. Any file added, removed or different: "changed".
// Main is built from `git archive origin/main` in the OS temp folder with this worktree's installed
// packages: no git worktree or branch, and the owner's copy is never touched. The build is
// deterministic (checked: two builds in one folder, and builds in two folders at the same depth,
// hash the same; the service-worker helper's file name depends on the folder's depth), so no file
// is left out of the comparison: both sides always build in the very same folder. Results are
// cached per exact source and per version of this script (see `key`), so only the first check
// after an edit builds.
// Usage: node harness/verify/site-check.mjs   Prints the verdict and how long it took; exit 0 when
// identical, 1 when changed (or when it can't tell: a build failed, no origin/main).
// Node: import { siteCheck } from "./site-check.mjs"  →  { identical, reason, seconds }
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { outDir } from "./browser.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
/** This checkout's root; set by siteCheck, inside its guard, so a git failure there fails safe. */
let app;
const git = (args, input) =>
  execFileSync("git", ["-C", app, ...args], { encoding: "utf8", input, maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "ignore"] });
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
/** This script's own code: a change to how it builds or compares never reuses older results. */
const SELF = sha256(fs.readFileSync(fileURLToPath(import.meta.url)));

/** Vercel's two kinds of deploy: VERCEL_ENV decides analytics (production) and the lab (preview). */
const VARIANTS = ["production", "preview"];

/**
 * Files that change what a visitor gets without passing through `vite build`, or that would make
 * the comparison unfair: hosting config (redirects, headers) and the packages both builds borrow
 * from this worktree (main's own may differ). Any difference here: "changed", without building.
 */
const DEPLOY_FILES = /^(vercel\.json|\.vercelignore|package\.json|pnpm-lock\.yaml|\.npmrc|\.nvmrc|\.node-version|api\/.*|middleware\.[jt]s)$/;

/** path → git blob id, for every file a commit of this worktree would hold (untracked ones too). */
function worktreeFiles() {
  const paths = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
    .split("\0").filter((p) => p && fs.existsSync(path.join(app, p)) && fs.statSync(path.join(app, p)).isFile());
  const ids = git(["hash-object", "--stdin-paths"], paths.map((p) => path.join(app, p)).join("\n") + "\n").trim().split("\n");
  return new Map(paths.map((p, i) => [p, ids[i]]));
}

/** path → git blob id, for every file in a commit. */
function commitFiles(sha) {
  const out = new Map();
  for (const line of git(["ls-tree", "-r", "-z", sha]).split("\0")) {
    const m = line.match(/^\d+ blob ([0-9a-f]+)\t(.+)$/s);
    if (m) out.set(m[2], m[1]);
  }
  return out;
}

const fingerprint = (files) => sha256([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, id]) => `${id} ${p}`).join("\n"));

/** Every file in a build output: relative path → SHA-256. */
function hashTree(root) {
  const out = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else out[path.relative(root, full).split(path.sep).join("/")] = sha256(fs.readFileSync(full));
    }
  };
  walk(root);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Runs `vite build` in `dir` as a Vercel deploy of kind `variant`; resolves to its output's hashes. */
function build(dir, variant) {
  const env = { ...process.env, VERCEL_ENV: variant };
  // Only VERCEL_ENV may differ between the two sides: drop the shell's build switches.
  for (const k of Object.keys(env)) if (k === "NODE_ENV" || k === "ANALYZE" || k.startsWith("VITE_")) delete env[k];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(dir, "node_modules/vite/bin/vite.js"), "build"], { cwd: dir, env });
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    child.on("close", (code) => {
      // The prerender step reports a page it couldn't render but lets the build pass: count it as failed.
      const bad = code !== 0 ? `exit ${code}` : /\[prerender\] (Failed|Client entry)/.test(log) ? "a landing page failed to prerender" : null;
      if (bad) reject(new Error(`vite build (${variant}) in ${dir}: ${bad}\n${log.split("\n").slice(-15).join("\n")}`));
      else resolve(hashTree(path.join(dir, "build")));
    });
  });
}

/**
 * Hashes of one side's build, from the cache or built now in `dir` (emptied first). `fill(dir)`
 * puts that side's sources there. The key covers everything the output depends on: the exact
 * sources, the installed packages (pnpm's record of them), Node's version, the variant and this
 * script's own code.
 */
async function sideHashes({ name, files, fill, dir, variant, cacheDir, installed }) {
  const key = sha256([fingerprint(files), installed, process.version, variant, SELF].join("\n"));
  const cached = path.join(cacheDir, `${key}.json`);
  if (fs.existsSync(cached)) return { hashes: JSON.parse(fs.readFileSync(cached, "utf8")), built: false };
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fill(dir);
  fs.symlinkSync(path.join(app, "node_modules"), path.join(dir, "node_modules"), "dir");
  const hashes = await build(dir, variant);
  fs.writeFileSync(`${cached}.${process.pid}`, JSON.stringify(hashes));
  fs.renameSync(`${cached}.${process.pid}`, cached);
  return { hashes, built: name };
}

export async function siteCheck() {
  const started = Date.now();
  const done = (identical, reason) => ({ identical, reason, seconds: Math.round((Date.now() - started) / 100) / 10 });
  let sha, mine, main;
  try {
    app = execFileSync("git", ["-C", here, "rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return done(false, "git can't find this checkout, so treat it as changed");
  }
  try {
    sha = git(["rev-parse", "--verify", "-q", "origin/main^{commit}"]).trim();
  } catch {
    return done(false, "no origin/main to compare with");
  }
  try {
    mine = worktreeFiles();
    main = commitFiles(sha);
  } catch (e) {
    return done(false, `git couldn't list the files to compare, so treat it as changed: ${String(e.message ?? e).split("\n")[0]}`);
  }
  if (fingerprint(mine) === fingerprint(main)) return done(true, "same sources as main");

  const differing = [...new Set([...mine.keys(), ...main.keys()])].filter((p) => mine.get(p) !== main.get(p));
  const deploy = differing.filter((p) => DEPLOY_FILES.test(p));
  if (deploy.length) return done(false, `hosting or package files differ from main: ${deploy.join(", ")}`);

  const own = path.join(app, "node_modules");
  const lock = path.join(own, ".pnpm", "lock.yaml");
  if (!fs.existsSync(lock)) return done(false, `no installed packages in ${own}`);
  const installed = sha256(fs.readFileSync(lock));
  let cacheDir, runDir;
  try {
    cacheDir = outDir("site-check", "cache");
    runDir = outDir("site-check", `run-${process.pid}`);
    fs.mkdirSync(cacheDir, { recursive: true });
  } catch (e) {
    return done(false, `no temp folder for the builds, so treat it as changed: ${String(e.message ?? e).split("\n")[0]}`);
  }
  try {
    // allSettled: when one build fails, the other still finishes before its folder is removed.
    const settled = await Promise.allSettled(VARIANTS.map(async (variant) => {
      // Both sides build in the same folder, one after the other, so not even a path could differ.
      const dir = path.join(runDir, variant);
      const common = { dir, variant, cacheDir, installed };
      const base = await sideHashes({
        ...common, name: "main", files: main,
        fill: (d) => execFileSync("sh", ["-c", 'git -C "$1" archive "$2" | tar -x -C "$3"', "sh", app, sha, d]),
      });
      const head = await sideHashes({
        ...common, name: "this worktree", files: mine,
        fill: (d) => {
          for (const p of mine.keys()) {
            fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
            fs.copyFileSync(path.join(app, p), path.join(d, p));
          }
        },
      });
      const names = [...new Set([...Object.keys(base.hashes), ...Object.keys(head.hashes)])].sort();
      return { variant, diff: names.filter((n) => base.hashes[n] !== head.hashes[n]), built: [base.built, head.built].filter(Boolean) };
    }));
    const failed = settled.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
    const results = settled.map((r) => r.value);
    const changed = results.filter((r) => r.diff.length);
    const built = [...new Set(results.flatMap((r) => r.built))];
    const note = built.length ? ` (built ${built.join(" and ")})` : " (cached builds)";
    if (!changed.length) return done(true, `every built file matches main's, production and preview builds${note}`);
    const list = changed.map((r) => `${r.variant}: ${r.diff.length} file(s), e.g. ${r.diff.slice(0, 4).join(", ")}`).join("; ");
    return done(false, `built files differ from main's: ${list}${note}`);
  } catch (e) {
    return done(false, `can't tell, so treat it as changed: ${String(e.message ?? e).split("\n").slice(0, 6).join("\n")}`);
  } finally {
    fs.rmSync(runDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await siteCheck();
  console.log(`${r.identical ? "built site identical to main" : "built site changed"}: ${r.reason} [${r.seconds}s]`);
  process.exit(r.identical ? 0 : 1);
}

// End-to-end smoke: every flow in flows.json loads with no console/page errors and shows its
// expected elements (a flow may set "renderMode": "canvas" to load the canvas renderer).
// Usage: node harness/verify/smoke.mjs [flows.json] [--changed] [--shard k/n] [--no-skip] [--theme <name>]
//   (dev server: harness/verify/serve.sh)
// First it asks site-check.mjs whether the built website is byte-for-byte identical to
// origin/main's; when it is (and the smoke suite's own files, this skip logic included, are
// unchanged too), it prints "built site identical to main: smoke skipped" and exits 0.
// --no-skip runs anyway.
// --changed (build rounds): only the flows for the files changed on this branch, chosen by
// areas.mjs, plus a small core; a file it doesn't map runs the full suite.
// The full run takes many minutes: run it in the background, or as shards (--shard 1/2 and
// --shard 2/2 run the first and second half of the flows; together they cover every flow once).
// --theme <name> (a theme's stored value, e.g. dark): every flow with that theme saved, in a
// browser with WebGPU on. A first visit to the app must show the theme (else the run stops at once,
// failing), each page then opens as a returning visitor's, and every flow fails whose app page
// shows another theme. Without it: Paper ("light"), as always.
// A flow may carry "inTheme": { "<theme>": { …fields } } for a theme whose own layout puts things
// elsewhere (its bars' sizes move a fit, a menu's gap): with --theme <theme>, those fields (path,
// actions, expect, expectText) replace the flow's own. Each states that theme's exact values; the
// flow's own fields are Paper's and every theme's without an entry.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { areaOf, CORE } from "./areas.mjs";
import { act, assertServerUp, BASE, launch, openPage, themeProblem, themeVisit } from "./browser.mjs";
import { siteCheck } from "./site-check.mjs";

const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? (argv.splice(argv.indexOf(name), 1), true) : false);
const noSkip = flag("--no-skip");
const changedOnly = flag("--changed");
const shardAt = argv.findIndex((a) => a === "--shard" || a.startsWith("--shard="));
const shardArg = shardAt < 0 ? null : argv[shardAt].includes("=") ? argv[shardAt].split("=")[1] : argv[shardAt + 1];
if (shardAt >= 0) argv.splice(shardAt, argv[shardAt].includes("=") ? 1 : 2);
const themeAt = argv.findIndex((a) => a === "--theme" || a.startsWith("--theme="));
const theme = themeAt < 0 ? null : argv[themeAt].includes("=") ? argv[themeAt].split("=")[1] : argv[themeAt + 1];
if (themeAt >= 0) {
  if (!theme || theme.startsWith("--")) { console.error("--theme wants a theme's stored value, e.g. --theme dark"); process.exit(1); }
  argv.splice(themeAt, argv[themeAt].includes("=") ? 1 : 2);
}
const file = argv[0] ?? fileURLToPath(new URL("./flows.json", import.meta.url));
const { flows: allFlows, ignoreErrors = [] } = JSON.parse(await readFile(file, "utf8"));

// Without a git checkout nothing can be compared with main: every check below then fails safe
// (no skip, the full suite).
const app = (() => {
  try {
    return execFileSync("git", ["-C", path.dirname(fileURLToPath(import.meta.url)), "rev-parse", "--show-toplevel"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    console.log("smoke: git can't find this checkout, so nothing can be compared with main: no skip, full suite");
    return null;
  }
})();
const git = (...args) => {
  if (!app) throw new Error("no git checkout");
  return execFileSync("git", ["-C", app, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
};
const groupOf = (flow) => flow.name.split(":")[0];

// The skip rule (owner, 2026-12-09): nothing to smoke when visitors would get the very same files.
// The suite's own files count too: a new or changed flow, runner or skip logic must still be shown
// to pass.
if (!noSkip) {
  const site = await siteCheck();
  const suite = ["flows.json", "smoke.mjs", "browser.mjs", "site-check.mjs", "areas.mjs"].map((f) => `harness/verify/${f}`)
    // Same blob as main's, or not: catches new (untracked) files and deleted ones too.
    .filter((f) => { try { return git("rev-parse", `origin/main:${f}`) !== git("hash-object", f); } catch { return true; } });
  if (site.identical && !suite.length) {
    console.log(`built site identical to main: smoke skipped (${site.reason}; checked in ${site.seconds}s)`);
    process.exit(0);
  }
  console.log(site.identical
    ? `built site identical to main, but the smoke suite changed on this branch (${suite.join(", ")}): running it`
    : `built site changed: ${site.reason} (checked in ${site.seconds}s)`);
}

let flows = allFlows;
if (changedOnly) flows = narrow();
if (shardArg) {
  const [k, n] = shardArg.split("/").map(Number);
  if (!(n >= 1 && k >= 1 && k <= n)) { console.error(`--shard wants k/n with 1 ≤ k ≤ n, got "${shardArg}"`); process.exit(1); }
  const size = Math.ceil(flows.length / n);
  const all = flows.length;
  flows = flows.slice((k - 1) * size, k * size);
  console.log(`shard ${k}/${n}: flows ${(k - 1) * size + 1}–${(k - 1) * size + flows.length} of ${all}`);
}
await assertServerUp();
const browser = await launch({ gpu: !!theme });
let remembered = {};
if (theme) {
  try {
    remembered = await themeVisit(browser, theme);
  } catch (e) {
    console.error(`\n✗ --theme ${theme}: ${e.message}\nNo flow was run.`);
    await browser.close();
    process.exit(1);
  }
  console.log(`theme "${theme}" shows on the app; every flow runs with it saved${Object.keys(remembered).length ? ` (and what the app kept on a first visit: ${Object.keys(remembered).join(", ")})` : ""}`);
}
let failed = 0;
let total = 0;
const failedNames = [];

for (const own of flows) {
  const flow = theme && own.inTheme?.[theme] ? { ...own, ...own.inTheme[theme] } : own;
  for (const device of flow.devices ?? ["desktop"]) {
    const { context, page, errors } = await openPage(browser, { device, renderMode: flow.renderMode, ...(theme && { theme, remembered }) });
    const problems = [];
    try {
      await page.goto(BASE + flow.path, { waitUntil: "networkidle", timeout: 30000 });
      await act(page, flow.actions);
      for (const sel of flow.expect ?? []) {
        if (!(await page.locator(sel).first().isVisible().catch(() => false))) problems.push(`missing ${sel}`);
      }
      for (const text of flow.expectText ?? []) {
        if (!(await page.getByText(text, { exact: false }).first().isVisible().catch(() => false))) problems.push(`missing text "${text}"`);
      }
    } catch (e) {
      problems.push(String(e.message ?? e).split("\n")[0]);
    }
    const wrong = theme && (await themeProblem(page, theme));
    if (wrong) problems.push(wrong);
    const real = errors.filter((e) => !ignoreErrors.some((pattern) => e.includes(pattern)));
    problems.push(...real);
    console.log(`${problems.length ? "✗" : "✓"} ${flow.name} [${device}]`);
    for (const p of problems) console.log(`    ${p}`);
    total++;
    if (problems.length) { failed++; failedNames.push(`${flow.name} [${device}]`); }
    await context.close();
  }
}
await browser.close();
console.log(`\n${total - failed}/${total} passed${theme ? ` (theme "${theme}")` : ""}${failed ? `; failed: ${failedNames.join(", ")}` : ""}`);
process.exit(failed ? 1 : 0);

/** --changed: the flows areas.mjs maps this branch's changed files to, plus CORE; an unmapped file → all. */
function narrow() {
  let base;
  try { base = git("merge-base", "origin/main", "HEAD").trim(); } catch { console.log("--changed: no origin/main to compare with: full suite"); return allFlows; }
  const files = [...new Set([...git("diff", "--name-only", "--no-renames", base).split("\n"),
    ...git("ls-files", "--others", "--exclude-standard").split("\n")].filter(Boolean))].sort();
  const why = new Map(); // group → the changed files that call for it
  const quiet = [];
  let edited = [];
  for (const f of files) {
    const area = areaOf(f);
    if (!area) {
      console.log(`--changed: ${f} is in no area of harness/verify/areas.mjs: full suite`);
      return allFlows;
    }
    if (area.groups === "edited flows") edited = editedFlows(base);
    else if (!area.groups.length) quiet.push(f);
    else for (const g of area.groups) why.set(g, [...(why.get(g) ?? []), f]);
  }
  // A group or core flow areas.mjs names but flows.json lacks (renamed?) would silently drop flows.
  const unknown = [...[...why.keys()].filter((g) => !allFlows.some((fl) => groupOf(fl) === g)),
    ...CORE.filter((n) => !allFlows.some((fl) => fl.name === n))];
  if (unknown.length) { console.log(`--changed: areas.mjs names flows that flows.json lacks (${unknown.join("; ")}): full suite`); return allFlows; }
  const picked = allFlows.filter((fl) => CORE.includes(fl.name) || why.has(groupOf(fl)) || edited.includes(fl.name));
  console.log(`--changed: ${picked.length} of ${allFlows.length} flows, for ${files.length} changed file(s):`);
  console.log(`  core (always): ${CORE.join("; ")}`);
  for (const [g, fs] of why) console.log(`  "${g}" (${allFlows.filter((fl) => groupOf(fl) === g).length} flows) for ${fs.join(", ")}`);
  if (edited.length) console.log(`  added or changed in flows.json: ${edited.join("; ")}`);
  if (quiet.length) console.log(`  no flows needed for ${quiet.join(", ")}`);
  return picked;
}

/** Names of the flows in flows.json that are new or different since the branch point. */
function editedFlows(base) {
  const before = new Map();
  try {
    for (const fl of JSON.parse(git("show", `${base}:harness/verify/flows.json`)).flows) before.set(fl.name, JSON.stringify(fl));
  } catch {}
  return allFlows.filter((fl) => before.get(fl.name) !== JSON.stringify(fl)).map((fl) => fl.name);
}

// End-to-end smoke: every flow in flows.json loads with no console/page errors and shows its
// expected elements (a flow may set "renderMode": "canvas" to load the canvas renderer).
// Usage: node harness/verify/smoke.mjs [flows.json] [--shard k/n]   (dev server: harness/verify/serve.sh)
// The full run takes about 13–17 minutes: run it in the background, or as shards (--shard 1/2 and
// --shard 2/2 run the first and second half of the flows; together they cover every flow once).
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { act, assertServerUp, BASE, launch, openPage } from "./browser.mjs";

const argv = process.argv.slice(2);
const shardAt = argv.findIndex((a) => a === "--shard" || a.startsWith("--shard="));
const shardArg = shardAt < 0 ? null : argv[shardAt].includes("=") ? argv[shardAt].split("=")[1] : argv[shardAt + 1];
if (shardAt >= 0) argv.splice(shardAt, argv[shardAt].includes("=") ? 1 : 2);
const file = argv[0] ?? fileURLToPath(new URL("./flows.json", import.meta.url));
const { flows: allFlows, ignoreErrors = [] } = JSON.parse(await readFile(file, "utf8"));
let flows = allFlows;
if (shardArg) {
  const [k, n] = shardArg.split("/").map(Number);
  if (!(n >= 1 && k >= 1 && k <= n)) { console.error(`--shard wants k/n with 1 ≤ k ≤ n, got "${shardArg}"`); process.exit(1); }
  const size = Math.ceil(allFlows.length / n);
  flows = allFlows.slice((k - 1) * size, k * size);
  console.log(`shard ${k}/${n}: flows ${(k - 1) * size + 1}–${(k - 1) * size + flows.length} of ${allFlows.length}`);
}
await assertServerUp();
const browser = await launch();
let failed = 0;
let total = 0;
const failedNames = [];

for (const flow of flows) {
  for (const device of flow.devices ?? ["desktop"]) {
    const { context, page, errors } = await openPage(browser, { device, renderMode: flow.renderMode });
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
console.log(`\n${total - failed}/${total} passed${failed ? `; failed: ${failedNames.join(", ")}` : ""}`);
process.exit(failed ? 1 : 0);

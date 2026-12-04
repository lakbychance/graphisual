// Screenshots of named moments in every theme, desktop and phone.
// Usage: node harness/verify/shots.mjs <label> [moments.json]
//   → ${TMPDIR:-/tmp}/graphisual-harness/<worktree-name>/shots/<label>/<moment>-<theme>-<device>.png
//   (outside the worktree; the folder is printed at the start and the end).
// A moment may set "renderMode": "canvas" to shoot that renderer instead of SVG.
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { act, assertServerUp, BASE, DEVICES, launch, openPage, outDir as tempDir, THEMES } from "./browser.mjs";

const label = process.argv[2];
if (!label) { console.error("usage: node harness/verify/shots.mjs <label> [moments.json]"); process.exit(1); }
const file = process.argv[3] ?? fileURLToPath(new URL("./moments.json", import.meta.url));
const { moments } = JSON.parse(await readFile(file, "utf8"));
const outDir = tempDir("shots", label) + "/";
await mkdir(outDir, { recursive: true });
console.log(`shots → ${outDir}`);
await assertServerUp();
const browser = await launch();

for (const m of moments) {
  for (const theme of m.themes ?? THEMES) {
    for (const device of m.devices ?? ["desktop", "phone"]) {
      const { context, page, errors } = await openPage(browser, { device, theme, renderMode: m.renderMode });
      await page.goto(BASE + m.path, { waitUntil: "networkidle", timeout: 30000 });
      await act(page, m.actions);
      await page.waitForTimeout(m.settle ?? 400);
      const path = `${outDir}${m.name}-${theme}-${device}.png`;
      await page.screenshot({ path, fullPage: m.fullPage ?? false });
      console.log(`${errors.length ? "!" : "·"} ${path}${errors.length ? `  (${errors.length} console errors)` : ""}`);
      await context.close();
    }
  }
}
await browser.close();
console.log(`shots written to ${outDir}`);

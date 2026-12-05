// Shared headless-browser helpers for smoke.mjs and shots.mjs (Google Chrome, else Playwright's Chromium).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = fileURLToPath(new URL(".", import.meta.url));
const git = (...args) =>
  execFileSync("git", ["-C", here, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/**
 * This worktree's job port, or null when there is none. new-work.sh writes it to `harness-port` in
 * the worktree's own git directory, so nothing lands in the working tree.
 */
function jobPort() {
  try {
    return readFileSync(path.join(git("rev-parse", "--absolute-git-dir"), "harness-port"), "utf8").trim() || null;
  } catch {
    return null;
  }
}

/**
 * Where per-run output (screenshots, logs) goes: outside the worktree, in the OS temp folder,
 * `$TMPDIR/graphisual-harness/<worktree-name>/<parts…>`.
 */
export function outDir(...parts) {
  return path.join(tmpdir(), "graphisual-harness", path.basename(git("rev-parse", "--show-toplevel")), ...parts);
}

/**
 * The dev server to test: $BASE when set explicitly; else this worktree's own port (the port file),
 * which wins over a stray exported $PORT so a check never tests another job's server by accident;
 * else $PORT; with none of these, null (assertServerUp says so).
 */
const port = jobPort() ?? process.env.PORT;
export const BASE = process.env.BASE ?? (port ? `http://localhost:${port}` : null);

export const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  // Opt-in only (moments list it in "devices"): a small laptop, where the Notebook and compare are tightest.
  laptop: { viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1 },
  landscape: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

/** App themes as persisted by the settings store (`SettingsStore` in localStorage). */
export const THEMES = ["light", "dark", "blueprint"];

export async function assertServerUp() {
  if (!BASE) {
    console.error("No dev server known for this worktree (new-work.sh records a port per job). Set BASE or PORT to the one you started.");
    process.exit(1);
  }
  try {
    await fetch(BASE);
  } catch {
    console.error(`No dev server at ${BASE}. Start it with harness/verify/serve.sh (in the background).`);
    process.exit(1);
  }
}

/**
 * Headless Google Chrome when it is installed (Playwright looks in its usual place on each OS); otherwise Playwright's own headless Chromium, which
 * the first run downloads once into Playwright's cache in the user's home folder (not the repo).
 */
export async function launch() {
  try {
    return await chromium.launch({ channel: "chrome", headless: true });
  } catch {
    try {
      return await chromium.launch({ headless: true });
    } catch {
      console.log("Google Chrome not found: downloading Playwright's headless Chromium (once; it is cached outside the repo)…");
      const cli = path.join(path.dirname(createRequire(import.meta.url).resolve("playwright-core/package.json")), "cli.js");
      execFileSync(process.execPath, [cli, "install", "--only-shell", "chromium"], { stdio: "inherit" });
      return chromium.launch({ headless: true });
    }
  }
}

/**
 * A page with a theme and render mode preset ("svg" | "canvas", default "svg"; "3d" only seeds the old stored value the app now migrates), sound off,
 * and console/page errors collected.
 */
export async function openPage(browser, { device = "desktop", theme = "light", renderMode = "svg" } = {}) {
  const context = await browser.newContext({ ...DEVICES[device], reducedMotion: "reduce" });
  // The dev server injects react-scan's FPS overlay, which covers the phone toolbar. Stub it out.
  await context.route("**/react-scan/**", (route) => route.fulfill({ contentType: "application/javascript", body: "" }));
  await context.addInitScript(([t, mode]) => {
    try {
      localStorage.setItem("SettingsStore", JSON.stringify({ state: { theme: t, renderMode: mode, soundEnabled: false }, version: 0 }));
    } catch {}
  }, [theme, renderMode]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  return { context, page, errors };
}

/** Runs a moment's actions: {press, times?} | {click: selector} | {tap: [x, y]} | {wait: ms} | {waitFor: selector}. */
export async function act(page, actions = []) {
  for (const a of actions) {
    if (a.press) for (let i = 0; i < (a.times ?? 1); i++) await page.keyboard.press(a.press);
    else if (a.click) await page.click(a.click);
    else if (a.tap) await page.mouse.click(a.tap[0], a.tap[1]);
    else if (a.waitFor) await page.waitForSelector(a.waitFor, { timeout: 10000 });
    else if (a.wait) await page.waitForTimeout(a.wait);
    // Turn or resize the window mid-flow, e.g. {resize: [844, 390]} for a phone turned sideways.
    else if (a.resize) await page.setViewportSize({ width: a.resize[0], height: a.resize[1] });
  }
}

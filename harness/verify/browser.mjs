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
 * Chrome's switches that turn WebGPU on in a headless browser (on the computer's own graphics chip:
 * Metal on macOS). A theme may need it (a theme's device check, `src/theme/needs.ts`): `launch({ gpu: true })`.
 */
export const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU", "--ignore-gpu-blocklist",
  ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];

/**
 * Headless Google Chrome when it is installed (Playwright looks in its usual place on each OS); otherwise Playwright's own headless Chromium, which
 * the first run downloads once into Playwright's cache in the user's home folder (not the repo).
 * `gpu`: with WebGPU on (`GPU_ARGS`).
 */
export async function launch({ gpu = false } = {}) {
  const args = gpu ? GPU_ARGS : [];
  try {
    return await chromium.launch({ channel: "chrome", headless: true, args });
  } catch {
    try {
      return await chromium.launch({ headless: true, args });
    } catch {
      console.log("Google Chrome not found: downloading Playwright's headless Chromium (once; it is cached outside the repo)…");
      const cli = path.join(path.dirname(createRequire(import.meta.url).resolve("playwright-core/package.json")), "cli.js");
      execFileSync(process.execPath, [cli, "install", "--only-shell", "chromium"], { stdio: "inherit" });
      return chromium.launch({ headless: true, args });
    }
  }
}

/**
 * A page with a theme and render mode preset ("svg" | "canvas", default "svg"; "3d" only seeds the old stored value the app now migrates), sound off,
 * and console/page errors collected. `remembered`: other stored values to seed before load, as
 * `themeVisit` returns them (what the app kept on an earlier visit).
 */
export async function openPage(browser, { device = "desktop", theme = "light", renderMode = "svg", remembered = {} } = {}) {
  const context = await browser.newContext({ ...DEVICES[device], reducedMotion: "reduce" });
  // The dev server injects react-scan's FPS overlay, which covers the phone toolbar. Stub it out.
  await context.route("**/react-scan/**", (route) => route.fulfill({ contentType: "application/javascript", body: "" }));
  await context.addInitScript(([t, mode, kept]) => {
    try {
      for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value);
      localStorage.setItem("SettingsStore", JSON.stringify({ state: { theme: t, renderMode: mode, soundEnabled: false }, version: 0 }));
    } catch {}
  }, [theme, renderMode, remembered]);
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

/**
 * The theme the app shows (`data-theme` on <html>, which it sets to the resolved theme) against the
 * one seeded: null when they agree, else what is wrong. "system" means the device's light or dark.
 * The app is at "/" (landing pages and design surfaces keep their own look: nothing to say there).
 * A name is a theme when it is the default (`THEMES[0]`, the tokens' base) or has its own token block.
 */
export async function themeProblem(page, theme) {
  const seen = await page.evaluate(([t, base]) => {
    const want = t === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : t;
    const app = location.pathname === "/" || location.pathname === "/index.html";
    const shown = document.documentElement.getAttribute("data-theme");
    const block = (sheets) => [...sheets].some((sheet) => {
      try {
        return [...sheet.cssRules].some((rule) => rule.selectorText?.includes(`[data-theme="${want}"]`)
          || (rule.cssRules && block([{ cssRules: rule.cssRules }])));
      } catch { return false; }
    });
    return { want, shown, app, known: want === base || block(document.styleSheets) };
  }, [theme, THEMES[0]]).catch(() => null);
  if (!seen || !seen.app) return null;
  if (seen.shown !== seen.want) return `theme not applied: the app shows "${seen.shown}", the run asked for "${seen.want}"`;
  if (!seen.known) return `theme not applied: "${seen.want}" has no colours of its own in the app's stylesheets (no such theme?)`;
  return null;
}

/**
 * A first visit to the app with `theme` saved, as a returning visitor's first visit was: it waits
 * (up to `ms`) for the app to show the theme and returns what the app kept in storage meanwhile
 * (besides the settings the checks seed), to seed every later page with (`openPage`'s
 * `remembered`), so each page opens as a returning visitor's does. Throws when the theme never
 * shows: this browser can't show it (a theme with a device check, `src/theme/needs.ts`), or the
 * name is wrong.
 */
export async function themeVisit(browser, theme, { ms = 15000 } = {}) {
  const { context, page } = await openPage(browser, { theme });
  try {
    await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 30000 });
    const end = Date.now() + ms;
    let problem = await themeProblem(page, theme);
    while (problem && Date.now() < end) {
      await page.waitForTimeout(250);
      problem = await themeProblem(page, theme);
    }
    if (problem) throw new Error(`${problem} on ${BASE}/ after ${ms / 1000}s: this browser can't show the theme, or there is no theme of that name`);
    // (The app's own stored values only: not the seeded settings, nor the dev server's overlay's.)
    return await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
      .filter(([key]) => key !== "SettingsStore" && !key.startsWith("react-scan"))));
  } finally {
    await context.close();
  }
}

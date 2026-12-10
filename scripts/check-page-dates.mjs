// Keeps each page's declared date honest (run by `pnpm lint`).
// A page's date feeds the sitemap and its structured data, and search engines trust it only while it
// is accurate. So when a page's content changed on this branch (since it left origin/main), its date
// must be later than main's (or today's), and never in the future. A page's content is:
//   - an algorithm page: its own file under src/pages/ and its own entry in src/landing/live/configs.ts
//     (with the comments and constants written just above that entry);
//   - the app page `/`: the title, meta tags, canonical link and JSON-LD in index.html.
// Without main's history (a shallow clone, as on Vercel) there is nothing to compare: it passes.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const PAGES = "src/pages";
const CONFIGS = "src/landing/live/configs.ts";
const APP = "index.html";
const PAGE_DATE = { exact: /const dateModified = "(\d{4}-\d{2}-\d{2})";/, loose: /\bdateModified\s*=/, form: 'const dateModified = "YYYY-MM-DD";' };
const APP_DATE = { exact: /"dateModified": "(\d{4}-\d{2}-\d{2})"/, loose: /dateModified/, form: '"dateModified": "YYYY-MM-DD" in its JSON-LD' };

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
const tryGit = (...args) => {
  try {
    return git(...args);
  } catch {
    return null;
  }
};

const main = ["origin/main", "main"].find((ref) => tryGit("rev-parse", "-q", "--verify", `${ref}^{commit}`));
const base = main && tryGit("merge-base", main, "HEAD")?.trim();
if (!base) {
  console.log("page dates: no main branch history here, nothing to compare");
  process.exit(0);
}
const onMain = (file) => tryGit("show", `${base}:${file}`);

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/** Each LiveConfig entry in configs.ts by export name, with the comments and constants just above it. */
function configEntries(source) {
  const entries = new Map();
  if (source === null) return entries;
  const lines = source.split("\n");
  let from = lines.findIndex((line) => /^export const \w+: LiveConfig = \{/.test(line));
  let name = null;
  lines.forEach((line, i) => {
    name ??= line.match(/^export const (\w+): LiveConfig = \{/)?.[1] ?? null;
    if (name && line === "};") {
      entries.set(name, lines.slice(from, i + 1).join("\n"));
      from = i + 1;
      name = null;
    }
  });
  return entries;
}

/** What search engines read from index.html, less the date itself: title, meta tags, canonical link, JSON-LD. */
function appSearchContent(html) {
  if (html === null) return null;
  const tags = html.match(/<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link rel="canonical"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g) ?? [];
  return tags.join("\n").replace(APP_DATE.exact, "").replace(/\s+/g, " ");
}

const configsNow = configEntries(readFileSync(CONFIGS, "utf8"));
const configsBefore = configEntries(onMain(CONFIGS));

const pages = readdirSync(PAGES, { recursive: true })
  .map(String)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => path.posix.join(PAGES, f.split(path.sep).join("/")))
  .map((file) => {
    const source = readFileSync(file, "utf8");
    const config = source.match(/import \{ (\w+) as live \} from "@\/landing\/live\/configs"/)?.[1];
    const before = onMain(file);
    return {
      name: `/${file.slice(PAGES.length + 1, -".tsx".length)}`,
      file,
      kind: PAGE_DATE,
      now: source,
      before,
      changed: before !== null && (before !== source || (config !== undefined && configsBefore.get(config) !== configsNow.get(config))),
      what: config ? `${file} or its entry "${config}" in ${CONFIGS}` : file,
    };
  });
const appNow = readFileSync(APP, "utf8");
const appBefore = onMain(APP);
pages.push({
  name: "/",
  file: APP,
  kind: APP_DATE,
  now: appNow,
  before: appBefore,
  changed: appBefore !== null && appSearchContent(appBefore) !== appSearchContent(appNow),
  what: `the title, meta tags or JSON-LD in ${APP}`,
});

const problems = [];
for (const page of pages) {
  const date = page.now.match(page.kind.exact)?.[1];
  if (!date) {
    problems.push(page.kind.loose.test(page.now)
      ? `${page.name}: the date in ${page.file} is written in a form this check can't read. Write it exactly as ${page.kind.form}.`
      : `${page.name}: ${page.file} declares no date. Add ${page.kind.form}, the day of its last significant change.`);
    continue;
  }
  if (date > today) {
    problems.push(`${page.name}: its date ${date} is in the future. Set it in ${page.file} to the day the page changed (today is ${today}).`);
    continue;
  }
  if (!page.changed) continue; // unchanged on this branch, or a new page (its date is whatever it says)
  const mainDate = page.before.match(page.kind.exact)?.[1];
  if (!mainDate) continue; // main predates the dates
  if (date > mainDate || date === today) continue;
  problems.push(
    `${page.name}: ${page.what} changed on this branch, but its date is still ${date} (main has ${mainDate}). ` +
      `Set its dateModified in ${page.file} to today, "${today}": it is the page's sitemap date and structured-data dateModified.`,
  );
}

if (problems.length) {
  console.error(`page dates: ${problems.length} page(s) need a new date\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`page dates: ${pages.length} pages checked against ${main}`);

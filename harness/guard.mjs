#!/usr/bin/env node
// PreToolUse guard (wired in .claude/settings.json) for Bash, Edit, Write, MultiEdit and
// NotebookEdit.
// Reads the hook's JSON on stdin. To block, it prints a plain-words reason on stderr and exits 2;
// otherwise it exits 0. If the guard itself breaks (a crash, a failed import), it blocks too: a
// broken guard fails closed rather than silently switching off. It is a seatbelt for agents, not
// a jail: it reads commands, it doesn't sandbox them (see harness/reference/guard.md).
// Self-check: bash harness/guard-check.sh (gate.sh runs it whenever harness/ or .claude/ changed).
//
// What it protects:
//  - `main`: no pushes to it, no merges into it, no switching a worktree to it, no moving its ref.
//  - The owner's own copy: any checkout whose branch is main/master, and the main checkout (first
//    in `git worktree list`) of the session's project whatever its branch. No Edit/Write to its
//    files; git there stays read-only (fetch and `worktree add` are fine, and
//    `git merge --ff-only --no-overwrite-ignore origin/main` when the copy is on main, clean and
//    strictly behind; then `npx -y pnpm@<version> install --frozen-lockfile`, with the version
//    its package.json pins (harness/pnpm.mjs), once it is clean and exactly at origin/main); and
//    obvious file-changing shell commands aimed at it are refused: `>`/`>>` into a file,
//    rm/rmdir/mv/cp/touch/mkdir/ln, `sed -i`, `perl -i`, tee, `--fix`, `--write`, and test
//    snapshot updates (`-u`/`--update`).
//  - Work in progress: no force/delete/mirror/bulk pushes, `reset --hard`, `clean -f`, branch
//    delete/force/rename, worktree remove/prune, rm/mv of a whole worktree, or stash (the stash
//    list is shared by every worktree, so one job's stash can land in the owner's copy; only
//    `stash list/show` pass). One exception: a finished job (clean, merged; see end-work.mjs) may
//    be removed with `git worktree remove <it>` and `git branch -d|-D work/<slug>`.
//  - Pushes: only `git push origin work/<slug>`.
//  - Merging pull requests: the owner does it on GitHub (`gh pr merge` and the merge APIs are blocked).
//  - Session links: no Claude Code session link in a commit message or a pull request's title or
//    body (-m/-F, --title/--body/--body-file, and heredoc text in the command). File contents aren't checked.
//  - Other people's processes: no stopping by name or port (pkill, killall, kill of what pgrep,
//    pidof, fuser or `lsof -t` find) and no `kill -1` / `kill 0`; they can hit the owner's own server
//    or browser. `kill <pid>` of what you started, and verify/servers.mjs, stay allowed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ASK = "Ask the owner if this is really needed.";
const MAIN = new Set(["main", "master"]);
// git subcommands that change files, the index or HEAD; refused in a checkout on main.
const GIT_WRITES = new Set([
  "add", "am", "apply", "checkout", "cherry-pick", "clean", "commit", "merge", "mv", "pull",
  "rebase", "reset", "restore", "revert", "rm", "stash", "switch", "update-ref",
]);
// Package-manager subcommands that change dependencies or build output; refused on main.
const PM_WRITES = new Set([
  "add", "build", "ci", "dedupe", "i", "import", "install", "link", "patch", "patch-commit",
  "remove", "rm", "un", "uninstall", "unlink", "up", "update", "upgrade",
]);
// Package-manager options that take a value as the next word.
const PM_VALUE_OPTS = new Set(["--filter", "-F", "--workspace", "-w", "--reporter"]);
// Shell commands that change every file they name, and those that change only their last operand.
const WRITES_ALL = new Set(["rm", "rmdir", "mv", "touch", "mkdir", "tee"]);
const WRITES_LAST = new Set(["cp", "ln"]);
const PUSH_REF = /^work\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

// Loaded in the try below, so that a broken end-work.mjs blocks instead of switching the guard off.
let FAST_FORWARD, notFastForwardable, notInstallable, notMerged, unfinishedWorktree, worktrees, pnpmSpec;

class Blocked extends Error {}
const block = (why) => { throw new Blocked(`Blocked by the guard: ${why}. ${ASK}`); };

const gitOut = (d, args) => {
  try { return execFileSync("git", ["-C", d, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { return null; }
};
const real = (p) => { try { return realpathSync(p); } catch { return p; } };
const checkouts = new Map();
/** { branch, top } of the git checkout containing `p` (nearest existing folder); nulls outside git. */
function checkoutAt(p) {
  let d = path.resolve(p);
  while (!existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  if (existsSync(d) && !statSync(d).isDirectory()) d = path.dirname(d);
  if (!checkouts.has(d)) {
    const top = gitOut(d, ["rev-parse", "--show-toplevel"]);
    checkouts.set(d, { branch: gitOut(d, ["symbolic-ref", "--short", "-q", "HEAD"]), top: top && real(top) });
  }
  return checkouts.get(d);
}
// The main checkout of the session's project (set once the hook input is read).
let ownerRoot = null;
/** True when `p` is in the owner's own copy: a checkout on main/master, or the project's main checkout. */
const onMain = (p) => {
  const { branch, top } = checkoutAt(p);
  return MAIN.has(branch ?? "") || (top !== null && top === ownerRoot);
};

const expandHome = (p) => (p === "~" || p.startsWith("~/") ? (process.env.HOME ?? "") + p.slice(1) : p);
const resolveIn = (dir, p) => path.resolve(dir, expandHome(p));

/** "the owner's own copy" refusal for a command that would change files at `where`. */
function refuseOwnerCopy(what, where) {
  block(`${what} would change files in the owner's own copy (${where}); work in the job's worktree (harness/new-work.sh)`);
}

/** Reads a heredoc delimiter starting at cmd[i] === "<<"; returns { delim, dash } or null. */
function heredocAt(cmd, i) {
  if (cmd[i] !== "<" || cmd[i + 1] !== "<" || cmd[i + 2] === "<" || cmd[i - 1] === "<") return null;
  let j = i + 2;
  const dash = cmd[j] === "-";
  if (dash) j++;
  while (cmd[j] === " " || cmd[j] === "\t") j++;
  const m = /^(?:'([^']*)'|"([^"]*)"|\\?([A-Za-z0-9_.-]+))/.exec(cmd.slice(j));
  return m ? { delim: m[1] ?? m[2] ?? m[3], dash } : null;
}

/** Index just past the heredoc bodies that start after the newline at cmd[i]; each body's text goes to its `body`. */
function skipHeredocs(cmd, i, pending) {
  let pos = i + 1;
  for (const hd of pending) {
    const { delim, dash } = hd;
    while (pos <= cmd.length) {
      const end = cmd.indexOf("\n", pos);
      const line = cmd.slice(pos, end < 0 ? cmd.length : end);
      pos = end < 0 ? cmd.length + 1 : end + 1;
      if ((dash ? line.replace(/^\t+/, "") : line) === delim) break;
      hd.body(line);
    }
  }
  pending.length = 0;
  return Math.min(pos, cmd.length) - 1; // the loop's i++ lands on the first char after the bodies
}

/**
 * Splits a shell command into simple commands (arrays of words), honouring quotes and heredocs.
 * Each array's `heredoc` holds the text of the heredocs it opened (data, not commands).
 */
function segments(cmd) {
  const out = [];
  const pending = [];
  const bodies = [];
  let words = [], word = "", inWord = false, quote = null;
  const endWord = () => { if (inWord) words.push(word); word = ""; inWord = false; };
  const endSeg = () => { endWord(); if (words.length) out.push(words); words = []; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote === "'") { if (c === "'") quote = null; else word += c; continue; }
    const hd = quote !== "'" ? heredocAt(cmd, i) : null;
    if (hd) { const seg = out.length; pending.push({ ...hd, body: (line) => { bodies[seg] = (bodies[seg] ?? "") + line + "\n"; } }); }
    if (c === "\n" && pending.length) {
      // A heredoc body is data (a commit message, a file's text), never commands.
      i = skipHeredocs(cmd, i, pending);
      if (!quote) endSeg();
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === "\\" && i + 1 < cmd.length) word += cmd[++i];
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; inWord = true; continue; }
    if (c === "\\" && i + 1 < cmd.length) { word += cmd[++i]; inWord = true; continue; }
    if (c === " " || c === "\t") { endWord(); continue; }
    if (c === "&" && (cmd[i - 1] === ">" || cmd[i + 1] === ">")) { word += c; inWord = true; continue; } // 2>&1, &>
    if (";&|\n()`".includes(c)) { endSeg(); continue; }
    word += c; inWord = true;
  }
  endSeg();
  out.forEach((words, k) => { words.heredoc = bodies[k] ?? ""; });
  return out;
}

const SESSION_LINK = /claude\.ai\/code\/session|^\s*Claude-Session:/im;
/**
 * Refuses a commit message or pull request title/body holding a Claude Code session link. `texts`
 * are the inline values; `file` a message/body file (read if it can be; `-` is stdin). A file read
 * from stdin, or not written yet, is most likely the command's own heredoc, so that text counts too.
 */
function checkSessionLink(what, texts, file, words, here) {
  const all = [...texts, words.heredoc ?? ""];
  if (file !== undefined) {
    let read = null;
    if (file !== "-") { try { read = readFileSync(resolveIn(here, file), "utf8"); } catch { /* not written yet */ } }
    all.push(read ?? words.allHeredocs ?? "");
  }
  if (all.some((t) => SESSION_LINK.test(t))) {
    block(`${what} holds a Claude Code session link (claude.ai/code/session_… or a Claude-Session: line); keep the other attribution lines (Co-Authored-By, "Generated with Claude Code") and drop the session link (CLAUDE.md, safety rules)`);
  }
}

/** Values of the given options: `--long v`, `--long=v`, `-x v`, `-xv`, or ending a cluster like `-am v`. */
function optionValues(args, short, long) {
  const vals = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") break;
    const eq = /^(--[A-Za-z-]+)=(.*)$/s.exec(a);
    if (eq) { if (long.includes(eq[1])) vals.push(eq[2]); continue; }
    if (long.includes(a)) { vals.push(args[++i] ?? ""); continue; }
    if (!/^-[A-Za-z]/.test(a)) continue;
    const k = [...a.slice(1)].findIndex((c) => short.includes(c));
    if (k >= 0) vals.push(k + 2 < a.length ? a.slice(k + 2) : (args[++i] ?? ""));
  }
  return vals;
}

/**
 * One simple command → { words, env, writes }: redirections removed (files written by `>`/`>>`
 * collected in `writes`, except /dev/* and fd copies like 2>&1), leading VAR=value words collected
 * in `env`, and wrappers (env, command [-p], time, nohup, exec, sudo) dropped.
 */
function parse(all) {
  const rest = [], writes = [], env = {};
  for (let i = 0; i < all.length; i++) {
    const w = all[i];
    const m = /^(\d*|&)(>>?|>\||<<?-?|<)(.*)$/.exec(w);
    if (!m) { rest.push(w); continue; }
    const target = m[3] !== "" ? m[3] : all[++i];
    if (m[2].startsWith(">") && target !== undefined && !target.startsWith("&") && !target.startsWith("/dev/")) writes.push(target);
  }
  let i = 0;
  for (;;) {
    const w = rest[i];
    if (w === undefined) break;
    const a = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(w);
    if (a) { env[a[1]] = a[2]; i++; continue; }
    if (["env", "command", "time", "nohup", "exec", "sudo"].includes(w)) {
      i++;
      while (rest[i]?.startsWith("-")) i += rest[i] === "-u" ? 2 : 1; // env -i, env -u X, command -p, sudo -E
      continue;
    }
    break;
  }
  return { words: rest.slice(i), env, writes };
}

function checkGit(args, cwd, env) {
  let dir = cwd, i = 0;
  if (env.GIT_WORK_TREE) dir = resolveIn(cwd, env.GIT_WORK_TREE);
  else if (env.GIT_DIR) dir = resolveIn(cwd, env.GIT_DIR);
  while (i < args.length && args[i].startsWith("-")) {
    const a = args[i];
    const val = /^--(work-tree|git-dir)=(.*)$/.exec(a);
    if (a === "-C") { dir = resolveIn(dir, args[i + 1] ?? ""); i += 2; }
    else if (val) { dir = resolveIn(cwd, val[2]); i++; }
    else if (a === "--work-tree" || a === "--git-dir") { dir = resolveIn(cwd, args[i + 1] ?? ""); i += 2; }
    else if (a === "-c") i += 2;
    else i++;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (!sub) return;
  const has = (re) => rest.some((w) => re.test(w));

  if (sub === "push") {
    if (has(/^(--force|--force-with-lease|--force-if-includes)(=|$)|^-[A-Za-z]*f[A-Za-z]*$|^\+/)) block("force pushes are not allowed (they overwrite history on GitHub)");
    if (has(/^(--mirror|--all|--branches|--tags|--delete|--prune)$|^-[A-Za-z]*d[A-Za-z]*$|^:/)) block("mirror, bulk and delete pushes are not allowed");
    if (rest.some((w) => w.split(/[:/]/).some((part) => MAIN.has(part)) && !PUSH_REF.test(w))) block("pushing to main is not allowed (main changes only when the owner merges a pull request)");
    const opts = rest.filter((w) => w.startsWith("-"));
    const pos = rest.filter((w) => !w.startsWith("-"));
    const okOpts = opts.every((o) => ["-u", "--set-upstream", "-q", "--quiet", "-v", "--verbose"].includes(o));
    if (!okOpts || pos.length !== 2 || pos[0] !== "origin" || !PUSH_REF.test(pos[1])) {
      block("the only push allowed is 'git push origin work/<slug>' for the job's own branch");
    }
    return;
  }
  if ((sub === "checkout" || sub === "switch") && rest.some((w) => MAIN.has(w))) {
    block("switching a worktree to main is not allowed (main belongs to the owner's own copy)");
  }
  if (sub === "update-ref" && rest.some((w) => MAIN.has(w) || /^refs\/heads\/(main|master)$/.test(w))) {
    block("moving main by hand is not allowed (main changes only when the owner merges a pull request)");
  }
  if (sub === "reset" && rest.includes("--hard")) block("'git reset --hard' throws away uncommitted work");
  if (sub === "clean" && has(/^--force$|^-[A-Za-z]*f[A-Za-z]*$/)) block("'git clean -f' deletes files for good");
  if (sub === "branch" && has(/^--(delete|force|move)$|^-[A-Za-z]*[dDfmM][A-Za-z]*$/)) {
    // The one exception: deleting a finished job's branch (merged, and no worktree has it).
    const names = rest.filter((w) => !w.startsWith("-"));
    if (!names.length || !rest.every((w) => /^(-d|-D|--delete)$/.test(w) || !w.startsWith("-"))) {
      block("deleting, forcing or renaming branches is not allowed");
    }
    const why = names.map((b) => (worktrees(dir).some((w) => w.branch === b) ? `${b} is still checked out in a worktree` : notMerged(dir, b))).find(Boolean);
    if (why) block(`deleting a branch is allowed only for a finished job (harness/end-work.mjs): ${why}`);
  }
  if (sub === "worktree" && rest[0] === "prune") block("pruning worktrees is not allowed");
  if (sub === "worktree" && rest[0] === "remove") {
    const pos = rest.slice(1).filter((w) => !w.startsWith("-"));
    const why = rest.length !== 2 || pos.length !== 1 ? "only 'git worktree remove <job worktree>', without options" : unfinishedWorktree(resolveIn(dir, pos[0]));
    if (why) block(`removing a worktree is allowed only for a finished job (harness/end-work.mjs): ${why}`);
  }
  if (sub === "commit") {
    checkSessionLink("this commit message", optionValues(rest, ["m"], ["--message"]), optionValues(rest, ["F"], ["--file"])[0], args, dir);
  }
  if (sub === "stash" && !["list", "show"].includes(rest[0])) {
    block("git stash is not allowed: every worktree shares one stash list with the owner's copy (commit to the job branch, or save a patch in your scratch folder)");
  }
  // The owner's copy may be fast-forwarded to origin/main, never over ignored files, and only
  // when it is on main, clean and behind. Exactly the command syncOwner runs, options in any order.
  if (sub === "merge" && onMain(dir) && rest.length === FAST_FORWARD.length - 1 && FAST_FORWARD.slice(1).every((w) => rest.includes(w))) {
    const why = notFastForwardable(dir);
    if (why) block(`the owner's own copy may only be fast-forwarded when it is on main, clean and behind GitHub's main, but ${why}`);
    return;
  }
  if (GIT_WRITES.has(sub) && onMain(dir)) {
    block(`'git ${sub}' here would change the owner's own copy (${dir}; merges into main happen only on GitHub); work in the job's worktree (harness/new-work.sh)`);
  }
}

function checkGh(args, here) {
  // Positional words only, skipping global flags and their values (-R/--repo <owner/name>).
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    if (["-R", "--repo", "--hostname"].includes(args[i])) { i++; continue; }
    if (args[i].startsWith("-")) continue;
    pos.push(args[i]);
  }
  if (pos[0] === "pr" && pos[1] === "merge") block("only the owner merges pull requests, on GitHub");
  if (pos[0] === "api" && args.some((w) => /(^|\/)(merges|pulls\/\d+\/merge)(\/|\?|$)|mergePullRequest|enablePullRequestAutoMerge/.test(w))) block("only the owner merges pull requests, on GitHub");
  if (pos[0] === "repo" && pos[1] === "delete") block("deleting the repository is not allowed");
  if (pos[0] === "pr" && (pos[1] === "create" || pos[1] === "edit")) {
    const texts = optionValues(args, ["t", "b"], ["--title", "--body"]);
    checkSessionLink("this pull request's title or body", texts, optionValues(args, ["F"], ["--body-file"])[0], args, here);
  }
}

/** Package-manager calls: refuses dependency/build changes on main; returns { dir, sub, after } or null. */
function checkPackageManager(words, cwd) {
  const at = words.findIndex((w) => /^(pnpm|npm|yarn)(@[^\s]*)?$/.test(path.basename(w)));
  if (at < 0) return null;
  let dir = cwd, sub, subAt = -1;
  for (let i = at + 1; i < words.length; i++) {
    const w = words[i];
    const eq = /^(--dir|--prefix|-C)=(.*)$/.exec(w);
    if (eq) { dir = resolveIn(dir, eq[2]); continue; }
    if (w === "-C" || w === "--dir" || w === "--prefix") { dir = resolveIn(dir, words[i + 1] ?? ""); i++; continue; }
    if (PM_VALUE_OPTS.has(w)) { i++; continue; }
    if (w.startsWith("-")) continue;
    sub = w; subAt = i; break;
  }
  // After a fast-forward, exactly `npx -y pnpm@<version> install --frozen-lockfile` (a --dir
  // option is fine), with the version that copy's package.json pins, in an owner's copy that is
  // clean and exactly at origin/main.
  const between = words.slice(at + 1, subAt);
  if (sub === "install" && words[at] === (pnpmSpec(dir) ?? "pnpm@<none pinned>") && words.slice(subAt + 1).join(" ") === "--frozen-lockfile" &&
      between.every((w, i) => /^(-C|--dir)(=|$)/.test(w) || /^(-C|--dir)$/.test(between[i - 1] ?? "")) && onMain(dir)) {
    const why = notInstallable(dir);
    if (why) refuseOwnerCopy(`'install' (allowed there only when it is on main, clean and exactly at GitHub's main, but ${why})`, dir);
    return { dir, sub, after: words.slice(subAt + 1) };
  }
  if (sub && PM_WRITES.has(sub) && onMain(dir)) refuseOwnerCopy(`'${sub}'`, dir);
  return { dir, sub, after: words.slice(subAt + 1) };
}

/** Tools that rewrite files in place (--fix, --write, snapshot updates), aimed at `dir`. */
function checkRewrites(words, dir, pm) {
  if (words.some((w) => w === "--fix" || w === "--write") && onMain(dir)) refuseOwnerCopy("rewriting files (--fix/--write)", dir);
  const vt = words.findIndex((w) => path.basename(w) === "vitest");
  const testArgs = vt >= 0 ? words.slice(vt + 1) : /^test(:|$)/.test(pm?.sub ?? "") ? pm.after : [];
  if (testArgs.some((w) => w === "-u" || w === "--update") && onMain(dir)) refuseOwnerCopy("updating test snapshots", dir);
}

/** Shell commands that change files: refused when what they change is in a checkout on main. */
function checkFileWrites(head, args, here, writes) {
  for (const t of writes) {
    const abs = resolveIn(here, t);
    if (onMain(abs)) refuseOwnerCopy(`writing to ${t}`, abs);
  }
  const operands = args.filter((w) => !w.startsWith("-"));
  let targets = [];
  if (WRITES_ALL.has(head)) targets = operands;
  else if (WRITES_LAST.has(head)) {
    const t = args.indexOf("-t");
    targets = t >= 0 ? [args[t + 1] ?? ""] : operands.slice(-1);
  } else if (head === "sed" && args.some((w) => /^(-i|--in-place)/.test(w))) targets = [".", ...operands];
  else if (head === "perl" && args.some((w) => /^-[A-Za-z]*i/.test(w))) targets = [".", ...operands];
  for (const t of targets) {
    const abs = resolveIn(here, t);
    if (onMain(abs)) refuseOwnerCopy(`'${head}'`, abs);
    // A linked worktree's root holds a .git file: deleting or moving it skips end-work's checks.
    if (["rm", "rmdir", "mv"].includes(head) && existsSync(path.join(abs, ".git")) && statSync(path.join(abs, ".git")).isFile()) {
      block(`'${head}' on a whole worktree (${abs}) is not allowed; finished jobs are removed by harness/end-work.mjs`);
    }
  }
}

function checkSegment(raw, here, depth) {
  const { words, env, writes } = parse(raw);
  const head = words[0] ? path.basename(words[0]) : "";
  const args = words.slice(1);
  checkFileWrites(head, args, here, writes);
  const pm = checkPackageManager(words, here);
  checkRewrites(words, pm?.dir ?? here, pm);
  if (!head) return here;
  if (head === "cd" || head === "pushd") return resolveIn(here, args[0] ?? process.env.HOME ?? here);
  if (["bash", "sh", "zsh"].includes(head) && args.includes("-c") && depth < 3) { checkBash(args[args.indexOf("-c") + 1] ?? "", here, depth + 1); return here; }
  if (head === "eval" && depth < 3) { checkBash(args.join(" "), here, depth + 1); return here; }
  if (head === "xargs") {
    // xargs appends words we can't see, so a push through it can't be checked: refuse it.
    let i = 0;
    while (i < args.length && args[i].startsWith("-")) i += /^-[IinLPsEd]$/.test(args[i]) ? 2 : 1;
    const inner = args.slice(i);
    if (path.basename(inner[0] ?? "") === "git" && inner.includes("push")) block("pushes must be typed out in full ('git push origin work/<slug>'), not built by xargs");
    if (inner.length && depth < 3) checkSegment(inner, here, depth + 1);
    return here;
  }
  Object.assign(args, { heredoc: raw.heredoc, allHeredocs: raw.allHeredocs }); // for checkSessionLink
  if (head === "git") checkGit(args, here, env);
  else if (head === "gh") checkGh(args, here);
  return here;
}

const KILL_HOW = "stop what you started by its pid, or with 'node harness/verify/servers.mjs stop <your folder>'";
/** Refuses stopping processes by name or port, or all of them at once (see the header). */
function checkKills(segs) {
  const kills = [];
  let lookup = false;
  for (const raw of segs) {
    let { words } = parse(raw);
    if (path.basename(words[0] ?? "") === "xargs") {
      let i = 1;
      while (i < words.length && words[i].startsWith("-")) i += /^-[IinLPsEd]$/.test(words[i]) ? 2 : 1;
      words = words.slice(i);
    }
    const head = path.basename(words[0] ?? "");
    if (head === "pkill" || head === "killall") block(`'${head}' stops processes by name, which can hit the owner's own server or browser; ${KILL_HOW}`);
    if (head === "kill") kills.push(words.slice(1));
    if (["pgrep", "pidof", "fuser"].includes(head) || (head === "lsof" && words.some((w) => /^-[A-Za-z]*t/.test(w)))) lookup = true;
  }
  for (const args of kills) {
    let i = /^-[sn]$/.test(args[0] ?? "") ? 2 : /^-[A-Za-z0-9]+$/.test(args[0] ?? "") ? 1 : 0; // the signal
    if (args[i] === "--") i++;
    if (args.slice(i).some((t) => t === "-1" || t === "0")) block(`'kill ${args.join(" ")}' signals every process you own, or your whole session; ${KILL_HOW}`);
  }
  if (kills.length && lookup) block(`killing what pgrep, pidof, fuser or 'lsof -t' find goes by name or port, which can hit the owner's own server or browser; ${KILL_HOW}`);
}

function checkBash(command, cwd, depth = 0) {
  let here = cwd;
  const segs = segments(command);
  checkKills(segs);
  const allHeredocs = segs.map((s) => s.heredoc).join("");
  for (const raw of segs) here = checkSegment(Object.assign(raw, { allHeredocs }), here, depth);
}

function checkEdit(file, cwd) {
  if (!file) return;
  const abs = resolveIn(cwd, file);
  if (onMain(path.dirname(abs))) block(`${abs} is in the owner's own copy; edit the job's worktree instead (harness/new-work.sh)`);
}

/**
 * Any internal error blocks (exit 2) with a plain reason: a broken guard must not wave things
 * through. The message names nothing the broken guard would itself block: the session reports the
 * error to the owner, who can restore the guard from their last good commit in a terminal.
 */
function failClosed(e) {
  const detail = String(e?.message ?? e).split("\n")[0];
  const copy = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  process.stderr.write(`Blocked by the guard: the guard itself is broken (${detail}), so it blocks every call until it is repaired. ` +
    `Don't try to work around it: report this message to the owner. To repair it, a person can run in a terminal: ` +
    `git -C "${copy}" checkout HEAD -- harness .claude/settings.json\n`);
  process.exit(2);
}
process.on("uncaughtException", failClosed);
process.on("unhandledRejection", failClosed);

try {
  const ew = await import("./end-work.mjs");
  ({ FAST_FORWARD, notFastForwardable, notInstallable, notMerged, unfinishedWorktree, worktrees } = ew);
  ({ pnpmSpec } = await import("./pnpm.mjs"));
  const input = JSON.parse(readFileSync(0, "utf8") || "{}");
  const cwd = input.cwd || process.cwd();
  const main = worktrees(process.env.CLAUDE_PROJECT_DIR || cwd)[0]?.path;
  ownerRoot = main ? real(main) : null;
  const tool = input.tool_name ?? "";
  const ti = input.tool_input ?? {};
  if (tool === "Bash") checkBash(ti.command ?? "", cwd);
  else if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) checkEdit(ti.file_path ?? ti.notebook_path, cwd);
} catch (e) {
  if (e instanceof Blocked) { process.stderr.write(e.message + "\n"); process.exit(2); }
  failClosed(e);
}
process.exit(0);

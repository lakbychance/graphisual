#!/usr/bin/env node
// PreToolUse guard (wired in .claude/settings.json) for Bash, Edit, Write, MultiEdit and NotebookEdit.
// Reads the hook's JSON on stdin. To block, it prints a plain-words reason on stderr and exits 2;
// otherwise it exits 0. It is a seatbelt for agents, not a jail: it reads commands, it doesn't
// sandbox them (see "Limits" in harness/README.md). Self-check: bash harness/guard-check.sh
//
// What it protects:
//  - `main`: no pushes to it, no merges into it, no switching a worktree to it, no moving its ref.
//  - The owner's own copy, found generically as "any checkout whose branch is main/master": no
//    Edit/Write to its files; git there stays read-only (fetch and `worktree add` are fine); and
//    obvious file-changing shell commands aimed at it are refused (D122): `>`/`>>` into a file,
//    rm/rmdir/mv/cp/touch/mkdir/ln, `sed -i`, `perl -i`, tee, `--fix`, `--write`, and test
//    snapshot updates (`-u`/`--update`).
//  - Work in progress: no force/delete/mirror/bulk pushes, `reset --hard`, `clean -f`, branch
//    delete/force/rename, worktree remove/prune, or stash (the stash list is shared by every
//    worktree, so one job's stash can land in the owner's copy; only `stash list/show` pass).
//  - Pushes: only `git push origin work/<slug>` (and `git push origin rework`, the 2026-11 job).
//  - Merging pull requests: the owner does it on GitHub (`gh pr merge` and the merge APIs are blocked).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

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
const PM_VALUE_OPTS = new Set(["-C", "--dir", "--prefix", "--filter", "-F", "--workspace", "-w", "--reporter"]);
// Shell commands that change every file they name, and those that change only their last operand.
const WRITES_ALL = new Set(["rm", "rmdir", "mv", "touch", "mkdir", "tee"]);
const WRITES_LAST = new Set(["cp", "ln"]);
const PUSH_REF = /^(work\/[A-Za-z0-9][A-Za-z0-9._-]*|rework)$/;

class Blocked extends Error {}
const block = (why) => { throw new Blocked(`Blocked by the guard: ${why}. ${ASK}`); };

/** Branch checked out in the git checkout containing `p` (nearest existing folder), or null. */
function branchAt(p) {
  let d = path.resolve(p);
  while (!existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  if (existsSync(d) && !statSync(d).isDirectory()) d = path.dirname(d);
  try {
    return execFileSync("git", ["-C", d, "symbolic-ref", "--short", "-q", "HEAD"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim() || null;
  } catch {
    return null;
  }
}
const onMain = (p) => MAIN.has(branchAt(p) ?? "");

const expandHome = (p) => (p === "~" || p.startsWith("~/") ? (process.env.HOME ?? "") + p.slice(1) : p);
const resolveIn = (dir, p) => path.resolve(dir, expandHome(p));

/** "the owner's own copy" refusal for a command that would change files at `where`. */
function refuseOwnerCopy(what, where) {
  block(`${what} would change files in the owner's own copy (${where} is on main); work in the job's worktree (harness/new-work.sh)`);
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

/** Index just past the heredoc bodies that start after the newline at cmd[i]. */
function skipHeredocs(cmd, i, pending) {
  let pos = i + 1;
  for (const { delim, dash } of pending) {
    while (pos <= cmd.length) {
      const end = cmd.indexOf("\n", pos);
      const line = cmd.slice(pos, end < 0 ? cmd.length : end);
      pos = end < 0 ? cmd.length + 1 : end + 1;
      if ((dash ? line.replace(/^\t+/, "") : line) === delim) break;
    }
  }
  pending.length = 0;
  return Math.min(pos, cmd.length) - 1; // the loop's i++ lands on the first char after the bodies
}

/** Splits a shell command into simple commands (arrays of words), honouring quotes and heredocs. */
function segments(cmd) {
  const out = [];
  const pending = [];
  let words = [], word = "", inWord = false, quote = null;
  const endWord = () => { if (inWord) words.push(word); word = ""; inWord = false; };
  const endSeg = () => { endWord(); if (words.length) out.push(words); words = []; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote === "'") { if (c === "'") quote = null; else word += c; continue; }
    const hd = quote !== "'" ? heredocAt(cmd, i) : null;
    if (hd) pending.push(hd);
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
  return out;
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
  const branch = branchAt(dir);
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
    block("deleting, forcing or renaming branches is not allowed");
  }
  if (sub === "worktree" && ["remove", "prune"].includes(rest[0])) block("removing worktrees is not allowed (the owner removes old job folders)");
  if (sub === "stash" && !["list", "show"].includes(rest[0])) {
    block("git stash is not allowed: every worktree shares one stash list with the owner's copy (commit to the job branch, or save a patch in your scratch folder)");
  }
  if (sub === "merge" && branch && MAIN.has(branch)) block("merging into main happens only when the owner merges the pull request on GitHub");
  if (branch && MAIN.has(branch) && GIT_WRITES.has(sub)) {
    block(`'git ${sub}' here would change the owner's own copy (${dir} is on ${branch}); work in the job's worktree (harness/new-work.sh)`);
  }
}

function checkGh(args) {
  // Positional words only, skipping global flags and their values (-R/--repo <owner/name>).
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    if (["-R", "--repo", "--hostname"].includes(args[i])) { i++; continue; }
    if (args[i].startsWith("-")) continue;
    pos.push(args[i]);
  }
  if (pos[0] === "pr" && pos[1] === "merge") block("only the owner merges pull requests, on GitHub");
  if (pos[0] === "api" && args.some((w) => /(^|\/)(merges|pulls\/\d+\/merge)(\/|\?|$)/.test(w))) block("only the owner merges pull requests, on GitHub");
  if (pos[0] === "api" && args.some((w) => /mergePullRequest|enablePullRequestAutoMerge/.test(w))) block("only the owner merges pull requests, on GitHub");
  if (pos[0] === "repo" && pos[1] === "delete") block("deleting the repository is not allowed");
}

function checkPackageManager(words, cwd) {
  const at = words.findIndex((w) => /^(pnpm|npm|yarn)(@[^\s]*)?$/.test(path.basename(w)));
  if (at < 0) return;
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
  if (!sub) return;
  if (PM_WRITES.has(sub) && onMain(dir)) refuseOwnerCopy(`'${sub}'`, dir);
  const after = words.slice(subAt + 1);
  if (/^test(:|$)/.test(sub) && after.some((w) => w === "-u" || w === "--update") && onMain(dir)) {
    refuseOwnerCopy("updating test snapshots", dir);
  }
  if (after.some((w) => w === "--fix" || w === "--write") && onMain(dir)) refuseOwnerCopy("rewriting files (--fix/--write)", dir);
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
  }
  if (args.some((w) => w === "--fix" || w === "--write") && onMain(here)) refuseOwnerCopy("rewriting files (--fix/--write)", here);
  const vt = args.findIndex((w) => path.basename(w) === "vitest");
  const testArgs = head === "vitest" ? args : vt >= 0 ? args.slice(vt + 1) : [];
  if (testArgs.some((w) => w === "-u" || w === "--update") && onMain(here)) refuseOwnerCopy("updating test snapshots", here);
}

function checkSegment(raw, here, depth) {
  const { words, env, writes } = parse(raw);
  const head = words[0] ? path.basename(words[0]) : "";
  const args = words.slice(1);
  checkFileWrites(head, args, here, writes);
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
  if (head === "git") checkGit(args, here, env);
  else if (head === "gh") checkGh(args);
  checkPackageManager(words, here);
  return here;
}

function checkBash(command, cwd, depth = 0) {
  let here = cwd;
  for (const raw of segments(command)) here = checkSegment(raw, here, depth);
}

function checkEdit(file, cwd) {
  if (!file) return;
  const abs = resolveIn(cwd, file);
  const branch = branchAt(path.dirname(abs));
  if (branch && MAIN.has(branch)) {
    block(`${abs} is in a checkout on ${branch}, the owner's own copy; edit the job's worktree instead (harness/new-work.sh)`);
  }
}

let input = {};
try { input = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { process.exit(0); }
const cwd = input.cwd || process.cwd();
const tool = input.tool_name ?? "";
const ti = input.tool_input ?? {};
try {
  if (tool === "Bash") checkBash(ti.command ?? "", cwd);
  else if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) checkEdit(ti.file_path ?? ti.notebook_path, cwd);
} catch (e) {
  if (e instanceof Blocked) { process.stderr.write(e.message + "\n"); process.exit(2); }
  throw e;
}
process.exit(0);

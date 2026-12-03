#!/usr/bin/env node
// PreToolUse guard (wired in .claude/settings.json) for Bash, Edit, Write, MultiEdit and NotebookEdit.
// Reads the hook's JSON on stdin. To block, it prints a plain-words reason on stderr and exits 2;
// otherwise it exits 0. It is a seatbelt for agents, not a jail: it reads commands, it doesn't
// sandbox them. Self-check: bash harness/guard-check.sh
//
// What it protects:
//  - `main`: no pushes to it, no merges into it, no switching a worktree to it.
//  - The owner's own copy, found generically as "any checkout whose branch is main/master": no
//    Edit/Write to its files, and git there stays read-only (fetch and `worktree add` are fine).
//  - Work in progress: no force/delete/mirror/bulk pushes, `reset --hard`, `clean -f`, branch
//    delete/force/rename, worktree remove/prune, or stash (the stash list is shared by every
//    worktree, so one job's stash can land in the owner's copy; only `stash list/show` pass).
//  - Pushes: only `git push origin work/<slug>` (and `git push origin rework`, the 2026-11 job).
//  - Merging pull requests: the owner does it on GitHub (`gh pr merge` and the merge API are blocked).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ASK = "Ask the owner if this is really needed.";
const MAIN = new Set(["main", "master"]);
// git subcommands that change files, the index or HEAD; refused in a checkout on main.
const GIT_WRITES = new Set([
  "add", "am", "apply", "checkout", "cherry-pick", "clean", "commit", "merge", "mv", "pull",
  "rebase", "reset", "restore", "revert", "rm", "stash", "switch",
]);
// Package-manager subcommands that change dependencies or build output; refused on main.
const PM_WRITES = new Set([
  "add", "build", "ci", "dedupe", "i", "import", "install", "link", "patch", "patch-commit",
  "remove", "rm", "un", "uninstall", "unlink", "up", "update", "upgrade",
]);
const PUSH_REF = /^(work\/[A-Za-z0-9][A-Za-z0-9._-]*|rework)$/;

class Blocked extends Error {}
const block = (why) => { throw new Blocked(`Blocked by the guard: ${why}. ${ASK}`); };

/** Branch checked out in the git checkout containing `dir` (nearest existing folder), or null. */
function branchAt(dir) {
  let d = path.resolve(dir);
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

const expandHome = (p) => (p === "~" || p.startsWith("~/") ? (process.env.HOME ?? "") + p.slice(1) : p);

/** Splits a shell command into simple commands (arrays of words), honouring quotes. */
function segments(cmd) {
  const out = [];
  let words = [], word = "", inWord = false, quote = null;
  const endWord = () => { if (inWord) words.push(word); word = ""; inWord = false; };
  const endSeg = () => { endWord(); if (words.length) out.push(words); words = []; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote === "'") { if (c === "'") quote = null; else word += c; continue; }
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

/** Drops redirections (2>&1, >file, < in), leading VAR=value words and wrappers like env/sudo. */
function strip(all) {
  const words = [];
  for (let i = 0; i < all.length; i++) {
    if (/^(\d*|&)(>>?|<<?)$/.test(all[i])) { i++; continue; } // operator alone: its target follows
    if (/^(\d*|&)(>>?|<<?)/.test(all[i])) continue;
    words.push(all[i]);
  }
  let i = 0;
  while (i < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]) || ["env", "command", "time", "nohup", "exec", "sudo"].includes(words[i]))) i++;
  return words.slice(i);
}

function checkGit(args, cwd) {
  let dir = cwd, i = 0;
  while (i < args.length && args[i].startsWith("-")) {
    const a = args[i];
    if (a === "-C") { dir = path.resolve(dir, expandHome(args[i + 1] ?? "")); i += 2; }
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
  if (args[0] === "pr" && args[1] === "merge") block("only the owner merges pull requests, on GitHub");
  if (args[0] === "api" && args.some((w) => /(^|\/)(merges|pulls\/\d+\/merge)(\/|\?|$)/.test(w))) block("only the owner merges pull requests, on GitHub");
  if (args[0] === "repo" && args[1] === "delete") block("deleting the repository is not allowed");
}

function checkPackageManager(words, cwd) {
  const at = words.findIndex((w) => /^(pnpm|npm|yarn)(@[^\s]*)?$/.test(w));
  if (at < 0) return;
  let dir = cwd, sub;
  for (let i = at + 1; i < words.length; i++) {
    const w = words[i];
    if (w === "-C" || w === "--dir" || w === "--prefix") { dir = path.resolve(dir, expandHome(words[i + 1] ?? "")); i++; continue; }
    if (w.startsWith("-")) continue;
    sub = w; break;
  }
  if (!sub || !PM_WRITES.has(sub)) return;
  const branch = branchAt(dir);
  if (branch && MAIN.has(branch)) {
    block(`'${sub}' here would change the owner's own copy (${dir} is on ${branch}); work in the job's worktree (harness/new-work.sh)`);
  }
}

function checkBash(command, cwd, depth = 0) {
  let here = cwd;
  for (const raw of segments(command)) {
    const words = strip(raw);
    const [head, ...args] = words;
    if (!head) continue;
    if (head === "cd" || head === "pushd") { here = path.resolve(here, expandHome(args[0] ?? process.env.HOME ?? here)); continue; }
    if (["bash", "sh", "zsh"].includes(head) && args.includes("-c") && depth < 3) { checkBash(args[args.indexOf("-c") + 1] ?? "", here, depth + 1); continue; }
    if (head === "eval" && depth < 3) { checkBash(args.join(" "), here, depth + 1); continue; }
    if (head === "git") checkGit(args, here);
    else if (head === "gh") checkGh(args);
    checkPackageManager(words, here);
  }
}

function checkEdit(file, cwd) {
  if (!file) return;
  const abs = path.resolve(cwd, expandHome(file));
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

#!/usr/bin/env node
// Tidies finished jobs: removes a job's worktree (.claude/worktrees/<slug>) and its local branch
// work/<slug>, only when the worktree is clean and the job is merged into origin/main; first it stops
// every server and test browser still running from that worktree (verify/servers.mjs, --all), and
// keeps the job if its dev server still answers. Then it brings the owner's copy up to date, but
// only by a fast-forward of a clean copy on main that is behind origin/main, never over ignored
// local files, and reinstalls its packages if the lockfile changed. The guard allows the same commands typed by hand in
// exactly those cases, using the checks below.
// Usage: node harness/end-work.mjs [slug]   (no slug: every finished job; new-work.sh runs this)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pnpmSpec } from "./pnpm.mjs";

const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20000 }).trim();
const tryRun = (...a) => { try { return run(...a); } catch { return null; } };

/** Worktrees of the repo containing `dir`: [{ path, branch }], the main checkout (the owner's copy) first. */
export function worktrees(dir) {
  return (tryRun("git", ["worktree", "list", "--porcelain"], dir) ?? "").split("\n\n").filter(Boolean).map((b) => ({
    path: /^worktree (.*)$/m.exec(b)?.[1],
    branch: /^branch refs\/heads\/(.*)$/m.exec(b)?.[1] ?? null,
  }));
}

/** Where job worktrees live: `.claude/worktrees/` in the main checkout (gitignored). */
const jobsDir = (all) => path.join(all[0].path, ".claude", "worktrees");

/**
 * Why the job branch is not merged, or null when it is: its tip is in origin/main without ever
 * having been main's own tip (a merge commit; a job that hasn't committed yet doesn't count), or
 * its pull request is merged at this very commit (squash and rebase merges; asks gh).
 */
export function notMerged(repo, branch) {
  if (!/^work\/[a-z0-9][a-z0-9-]*$/.test(branch ?? "")) return `${branch} is not a job branch (work/<slug>)`;
  const tip = tryRun("git", ["rev-parse", "--verify", "-q", `refs/heads/${branch}`], repo);
  if (!tip) return `${branch} does not exist`;
  if (tryRun("git", ["merge-base", "--is-ancestor", tip, "origin/main"], repo) !== null) {
    return run("git", ["rev-list", "--first-parent", "origin/main"], repo).split("\n").includes(tip) ? `${branch} has no commits of its own yet` : null;
  }
  if (tryRun("gh", ["pr", "view", branch, "--json", "state,headRefOid", "-q", '.state + " " + .headRefOid'], repo) === `MERGED ${tip}`) return null;
  return `${branch} is not merged into origin/main, and gh shows no pull request merged at its last commit`;
}

/**
 * Why the worktree at `dir` must stay, or null when it is a clean job worktree whose branch is merged
 * and whose dev server is not answering (`server: false` skips that last check).
 */
export function unfinishedWorktree(dir, all = worktrees(dir), { server = true } = {}) {
  const abs = existsSync(dir) ? realpathSync(dir) : path.resolve(dir);
  const wt = all.slice(1).find((w) => w.path === abs);
  if (!wt || path.dirname(abs) !== jobsDir(all) || wt.branch !== `work/${path.basename(abs)}`) {
    return `${abs} is not a job worktree (.claude/worktrees/<slug> on branch work/<slug>)`;
  }
  if (tryRun("git", ["status", "--porcelain"], abs) !== "") return `${abs} has uncommitted or untracked files`;
  let port = null;
  try { port = readFileSync(path.join(run("git", ["rev-parse", "--absolute-git-dir"], abs), "harness-port"), "utf8").trim(); } catch {}
  if (server && port && tryRun("curl", ["-s", "-o", "/dev/null", "--max-time", "1", `http://localhost:${port}/`]) !== null) {
    return `${abs} still has its dev server answering on port ${port}; stop it first`;
  }
  return notMerged(abs, wt.branch);
}

/**
 * Why the owner's copy at `dir` can't be fast-forwarded to origin/main, or null when it can:
 * it is on main, has no local changes (staged, unstaged or untracked; ignored files don't count),
 * and its HEAD is strictly behind origin/main. Plain words, for the owner.
 */
export function notFastForwardable(dir) {
  const branch = tryRun("git", ["symbolic-ref", "--short", "-q", "HEAD"], dir);
  if (branch !== "main") return branch ? `it is on the branch ${branch}, not main` : "no branch is checked out in it";
  const changes = tryRun("git", ["--no-optional-locks", "status", "--porcelain"], dir);
  if (changes === null) return "its state could not be read";
  if (changes !== "") return "it has changes of its own (edited, staged or new files)";
  const head = tryRun("git", ["rev-parse", "HEAD"], dir);
  const up = tryRun("git", ["rev-parse", "--verify", "-q", "origin/main"], dir);
  if (!head || !up) return "GitHub's main is not known here yet";
  if (head === up) return "it is already up to date";
  if (tryRun("git", ["merge-base", "--is-ancestor", head, up], dir) !== null) return null;
  if (tryRun("git", ["merge-base", "--is-ancestor", up, head], dir) !== null) return "it has commits that are not on GitHub";
  return "it and GitHub's main have both changed since they last matched";
}

/** Why packages may not be installed in the owner's copy at `dir`, or null: on main, clean, at origin/main. */
export function notInstallable(dir) {
  const branch = tryRun("git", ["symbolic-ref", "--short", "-q", "HEAD"], dir);
  if (branch !== "main") return "it is not on main";
  if (tryRun("git", ["--no-optional-locks", "status", "--porcelain"], dir) !== "") return "it has changes of its own";
  const head = tryRun("git", ["rev-parse", "HEAD"], dir);
  return head && head === tryRun("git", ["rev-parse", "--verify", "-q", "origin/main"], dir) ? null : "it is not exactly at GitHub's main";
}

/** The fast-forward the harness may run in the owner's copy: it never overwrites ignored local files. */
export const FAST_FORWARD = ["merge", "--ff-only", "--no-overwrite-ignore", "origin/main"];

/**
 * Fast-forwards the owner's copy (the main checkout) when notFastForwardable allows, then reinstalls
 * its packages if the lockfile or package.json changed. One line per outcome.
 */
export function syncOwner(dir) {
  const owner = worktrees(dir)[0]?.path;
  if (!owner) return;
  if (tryRun("git", ["fetch", "-q", "origin", "main"], owner) === null) {
    console.log("owner copy: not updated, because GitHub could not be reached");
    return;
  }
  const why = notFastForwardable(owner);
  if (why === "it is already up to date") return console.log("owner copy: already up to date with GitHub's main");
  if (why) return console.log(`owner copy: not updated, because ${why}; it was left exactly as it is`);
  const before = run("git", ["rev-parse", "HEAD"], owner);
  try {
    execFileSync("git", FAST_FORWARD, { cwd: owner, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 });
  } catch (e) {
    // git lists the files it refused to overwrite on tab-indented lines.
    const files = String(e.stderr ?? "").split("\n").filter((l) => l.startsWith("\t")).map((l) => l.trim());
    return console.log(files.length
      ? `owner copy: not updated, because GitHub's main now has its own ${files.join(", ")}, which would replace your local (ignored) one; it was left exactly as it is`
      : "owner copy: not updated, because the fast-forward failed; it was left exactly as it is");
  }
  console.log(`owner copy: brought up to date with GitHub's main (${run("git", ["rev-parse", "--short", "HEAD"], owner)})`);
  if (!tryRun("git", ["diff", "--name-only", before, "HEAD", "--", "package.json", "pnpm-lock.yaml"], owner)) return;
  const spec = pnpmSpec(owner) ?? "pnpm@<version in package.json>";
  try {
    execFileSync("npx", ["-y", spec, "install", "--frozen-lockfile"], { cwd: owner, stdio: "ignore", timeout: 600000 });
    console.log("owner copy: its packages were reinstalled to match");
  } catch {
    console.log(`owner copy: its packages could not be reinstalled; running 'npx -y ${spec} install --frozen-lockfile' there fixes it`);
  }
}

async function main(slug) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  tryRun("git", ["fetch", "-q", "origin", "main"], here);
  const all = worktrees(here);
  const jobs = all.slice(1).filter((w) => path.dirname(w.path) === jobsDir(all) && (!slug || path.basename(w.path) === slug));
  if (slug && !jobs.length) { console.log(`end-work: no job worktree named ${slug}`); return 1; }
  for (const { path: wt, branch } of jobs) {
    let why = unfinishedWorktree(wt, all, { server: false });
    if (!why) {
      // A finished job: whatever still runs from its worktree (dev server, checks' leftovers) goes first.
      const { stopServers } = await import("./verify/servers.mjs");
      stopServers([wt], { all: true, prefix: `end-work: ${path.basename(wt)}:`, quiet: true });
      why = unfinishedWorktree(wt, all);
    }
    if (why) { if (slug) console.log(`end-work: kept: ${why}`); continue; }
    try {
      run("git", ["worktree", "remove", wt], all[0].path);
      run("git", ["branch", "-D", branch], all[0].path);
      console.log(`end-work: removed finished job ${path.basename(wt)} (its worktree and local branch ${branch})`);
    } catch (e) {
      console.log(`end-work: could not remove ${wt}: ${String(e.message).split("\n")[0]}`);
    }
  }
  syncOwner(here);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main(process.argv[2]));

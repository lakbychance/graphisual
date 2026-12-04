#!/usr/bin/env node
// Tidies finished jobs: removes a job's worktree (.claude/worktrees/<slug>) and its local branch
// work/<slug>, only when the worktree is clean and the job is merged into origin/main. The guard
// allows the same two commands typed by hand in exactly that case, using the checks below.
// Usage: node harness/end-work.mjs [slug]   (no slug: every finished job; new-work.sh runs this)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

/** Why the worktree at `dir` must stay, or null when it is a clean job worktree whose branch is merged. */
export function unfinishedWorktree(dir, all = worktrees(dir)) {
  const abs = existsSync(dir) ? realpathSync(dir) : path.resolve(dir);
  const wt = all.slice(1).find((w) => w.path === abs);
  if (!wt || path.dirname(abs) !== jobsDir(all) || wt.branch !== `work/${path.basename(abs)}`) {
    return `${abs} is not a job worktree (.claude/worktrees/<slug> on branch work/<slug>)`;
  }
  if (tryRun("git", ["status", "--porcelain"], abs) !== "") return `${abs} has uncommitted or untracked files`;
  return notMerged(abs, wt.branch);
}

function main(slug) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  tryRun("git", ["fetch", "-q", "origin", "main"], here);
  const all = worktrees(here);
  const jobs = all.slice(1).filter((w) => path.dirname(w.path) === jobsDir(all) && (!slug || path.basename(w.path) === slug));
  if (slug && !jobs.length) { console.log(`end-work: no job worktree named ${slug}`); return 1; }
  for (const { path: wt, branch } of jobs) {
    const why = unfinishedWorktree(wt, all);
    if (why) { if (slug) console.log(`end-work: kept: ${why}`); continue; }
    let port = null;
    try { port = readFileSync(path.join(run("git", ["rev-parse", "--absolute-git-dir"], wt), "harness-port"), "utf8").trim(); } catch {}
    if (port && tryRun("curl", ["-s", "-o", "/dev/null", "--max-time", "1", `http://localhost:${port}/`]) !== null) {
      console.log(`end-work: kept ${wt}: its dev server still answers on port ${port}; stop it, then run this again`);
      continue;
    }
    try {
      run("git", ["worktree", "remove", wt], all[0].path);
      run("git", ["branch", "-D", branch], all[0].path);
      console.log(`end-work: removed finished job ${path.basename(wt)} (its worktree and local branch ${branch})`);
    } catch (e) {
      console.log(`end-work: could not remove ${wt}: ${String(e.message).split("\n")[0]}`);
    }
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv[2]));

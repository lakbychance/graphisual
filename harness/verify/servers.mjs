#!/usr/bin/env node
// Servers and test browsers left running by checks: lists them, stops them, or fails when any are left.
// Usage: node harness/verify/servers.mjs <list|stop|check> [--all] [folder …]
//   folder  one or more roots (default: the worktree this script lives in). A root must be a job
//           worktree (or a folder inside one) or a folder inside the OS temp folder (a scratch folder).
//           Refused, stopping nothing: /, the home folder, the OS temp folder itself, a session's
//           shared scratchpad folder and Claude Code's temp area above it (see sharedScratch), the
//           owner's copy (the main checkout, or any checkout on main), and anything else.
//   list    every process listening on a TCP port, or a test browser (headless or automation-flagged
//           Chrome/Chromium/WebKit/Firefox), that a root owns; marks the job's own dev server (the port
//           in the worktree's harness-port file).
//   stop    stops those process trees (TERM, then KILL after a short grace) and waits for them to exit;
//           the job's own dev server stays up unless --all.
//   check   prints what is left (the job's dev server aside) and exits 1 if anything is.
// Exit: 0 ok, 1 leftovers (check), 2 a refused root or bad usage, 3 processes can't be inspected here.
//
// Ownership is decided by working directory and ancestry only, never by port number or name alone:
// a process is a root's when its working directory is inside the root, or it descends from such a
// process. Never owned (so never stopped, and owning nothing below them): this tool and the processes
// that started it, Claude Code sessions and their helpers (their direct children other than the
// Bash tool's shells) with all they start, anything attached to a terminal window (a person's), and
// anything whose working directory is the owner's copy or another job's worktree. A process name only says what kind of thing an owned process is (a browser), and
// the port file only says which owned server to keep.
// Node: import { stopServers } from "./verify/servers.mjs" (end-work.mjs uses it).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GRACE_MS = 3000; // after TERM, before KILL
const KILL_WAIT_MS = 3000; // after KILL
const BROWSER_EXE = /chrom|firefox|webkit|minibrowser|msedge|headless_shell|pw_run/i;
const BROWSER_FLAG = /--headless|--enable-automation|--remote-debugging-(pipe|port)|ms-playwright|-juggler|-marionette/;
const SESSION = /(^|\/)claude(\/versions\/\S+)?(\s|$)|@anthropic-ai\/claude-code|\/claude\.app\//i;
const SHELL = /^-?(zsh|bash|sh|dash|fish)$/;

const out = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000, maxBuffer: 64 << 20 });
  return r.error ? null : r.stdout;
};
const git = (dir, ...args) => {
  const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000 });
  return r.status === 0 ? r.stdout.trim() : null;
};
const real = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
const inside = (p, dir) => p === dir || p.startsWith(dir.endsWith("/") ? dir : dir + "/");

/** Worktree paths of the git repo containing `dir`, the main checkout first; [] outside git. */
function worktreesOf(dir) {
  return (git(dir, "worktree", "list", "--porcelain") ?? "").split("\n").filter((l) => l.startsWith("worktree ")).map((l) => real(l.slice(9)));
}

/** The job's dev-server port for a root that is (inside) a git worktree, or null. */
function portFile(root) {
  const gd = git(root, "rev-parse", "--absolute-git-dir");
  try { return gd ? readFileSync(path.join(gd, "harness-port"), "utf8").trim() || null : null; } catch { return null; }
}

/** The OS temp folders (real paths): a root may be inside one, never one of them or above them. */
function tempRoots() {
  return [...new Set([os.tmpdir(), process.env.TMPDIR, "/tmp", "/var/tmp"].filter(Boolean).map((p) => real(p.replace(/\/+$/, "") || "/")))];
}

/**
 * Why a folder inside a temp folder is shared by several agents, or null. Claude Code keeps every
 * session's files under <temp>/claude-<uid>/ and gives each session one folder named `scratchpad`
 * that all its agents share; each agent works in its own subfolder of it. So: inside a claude-<uid>
 * folder only what lies strictly below a `scratchpad` folder is accepted, and anywhere a folder that
 * is named `scratchpad`, or directly holds a `scratchpad` or `claude-<uid>` folder, is refused.
 */
function sharedScratch(dir) {
  const parts = dir.split("/");
  const area = parts.findIndex((p) => /^claude-\d+$/.test(p));
  const pad = parts.lastIndexOf("scratchpad");
  let holds = [];
  try { holds = readdirSync(dir).filter((e) => e === "scratchpad" || /^claude-\d+$/.test(e)); } catch { /* unreadable: judged by its path */ }
  if (pad === parts.length - 1 || holds.length) return "it is (or holds) a session's shared scratchpad, used by all of that session's agents; name your own subfolder of it";
  if (area >= 0 && pad < area) return "it is (inside) Claude Code's shared temp area, outside any agent's own scratch subfolder";
  return null;
}

/**
 * Checks the roots. Returns { roots: [{ dir, port }], protect: [dirs] } or { refused: "<plain reason>" }.
 * `protect` lists the owner's copies and other jobs' worktrees of the repos involved: never stopped.
 */
export function checkRoots(given) {
  const roots = [], protect = new Set();
  const home = real(os.homedir()), temps = tempRoots();
  const toolRepo = path.dirname(fileURLToPath(import.meta.url));
  for (const w of worktreesOf(toolRepo)) protect.add(w);
  for (const g of given) {
    if (!existsSync(g) || !statSync(g).isDirectory()) return { refused: `${g} is not a folder` };
    const dir = real(g);
    const no = (why) => ({ refused: `refused ${dir}: ${why}; nothing was stopped` });
    if (dir === "/") return no("it is the whole computer");
    if (inside(home, dir)) return no("it is the home folder (or holds it): everything a person runs is there");
    const temp = temps.find((t) => inside(t, dir));
    if (temp) return no("it is the OS temp folder itself (or holds it), shared by every tool; name your own scratch subfolder");
    const top = git(dir, "rev-parse", "--show-toplevel");
    if (top) {
      const wts = worktreesOf(dir);
      for (const w of wts) protect.add(w);
      const branch = git(dir, "symbolic-ref", "--short", "-q", "HEAD");
      if (real(top) === wts[0] || ["main", "master"].includes(branch ?? "")) {
        return no("it is (inside) the owner's own copy: the main checkout or a checkout on main, whose servers are the owner's");
      }
    } else if (!temps.some((t) => inside(dir, t))) {
      return no("it is neither a job worktree nor a folder inside the OS temp folder");
    } else if (sharedScratch(dir)) {
      return no(sharedScratch(dir));
    }
    roots.push({ dir, port: top ? portFile(dir) : null });
  }
  return { roots, protect: [...protect] };
}

/** "1d17h" from ps etime ([[dd-]hh:]mm:ss). */
function age(etime) {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime ?? "");
  if (!m) return etime ?? "?";
  const [d, h, min, s] = [m[1], m[2], m[3], m[4]].map((x) => Number(x ?? 0));
  return d ? `${d}d${h}h` : h ? `${h}h${min}m` : min ? `${min}m${s}s` : `${s}s`;
}

/** Every process: Map pid → { pid, ppid, etime, tty, cmd, cwd, ports }, or { error } when it can't be read. */
function processes() {
  const ps = out("ps", ["-A", "-ww", "-o", "pid=,ppid=,etime=,tty=,command="]);
  if (ps === null || !ps.trim()) return { error: "'ps' is not available here" };
  const cwds = out("lsof", ["-n", "-P", "-w", "-d", "cwd", "-F", "pn"]);
  const listen = out("lsof", ["-n", "-P", "-w", "-iTCP", "-sTCP:LISTEN", "-F", "pn"]);
  if (cwds === null || listen === null) return { error: "'lsof' is not available here (it tells each process's folder and ports)" };
  const procs = new Map();
  for (const line of ps.split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s(.*)$/.exec(line);
    if (m) procs.set(+m[1], { pid: +m[1], ppid: +m[2], etime: m[3], tty: m[4], cmd: m[5].trim(), cwd: null, ports: [] });
  }
  const eachField = (text, fn) => { let pid = 0; for (const l of text.split("\n")) { if (l[0] === "p") pid = +l.slice(1); else if (l[0] === "n") fn(procs.get(pid), l.slice(1)); } };
  eachField(cwds, (p, n) => { if (p) p.cwd = n; });
  eachField(listen, (p, n) => { const port = n.slice(n.lastIndexOf(":") + 1); if (p && !p.ports.includes(port)) p.ports.push(port); });
  return { procs };
}

/**
 * The servers and test browsers the roots own, as trees: [{ top, pids, ports, browser, dev, cwd, cmd, age }].
 * Returns { error } when processes can't be inspected.
 */
export function scan(roots, protect) {
  const { procs, error } = processes();
  if (error) return { error };
  const kids = new Map();
  for (const p of procs.values()) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(p.pid); }
  const self = new Set();
  for (let pid = process.pid; pid > 1 && !self.has(pid); pid = procs.get(pid)?.ppid ?? 0) self.add(pid);
  const inRoot = (cwd) => cwd !== null && roots.some((r) => inside(cwd, r.dir));
  const isSession = (p) => SESSION.test(p.cmd);
  const exe = (p) => path.basename(p.cmd.split(/\s/)[0] ?? "");
  // A Claude Code session's own helpers (its direct children other than the shells its Bash tool
  // runs commands in, e.g. tool servers) and everything they start.
  const helperMemo = new Map();
  const underHelper = (p, depth = 0) => {
    if (!p || p.pid <= 1 || depth > 200) return false;
    if (!helperMemo.has(p.pid)) {
      const parent = procs.get(p.ppid);
      helperMemo.set(p.pid, (parent && isSession(parent) && !isSession(p) && !SHELL.test(exe(p))) || underHelper(parent, depth + 1));
    }
    return helperMemo.get(p.pid);
  };
  // Never owned, and owning nothing below: see the header.
  const barred = (p) => self.has(p.pid) || p.pid <= 1 || isSession(p) || !/^(\?+|-)$/.test(p.tty) ||
    (!inRoot(p.cwd) && protect.some((d) => p.cwd !== null && inside(p.cwd, d))) || underHelper(p);
  const memo = new Map();
  const owned = (pid, depth = 0) => {
    const p = procs.get(pid);
    if (!p || depth > 200) return false;
    if (!memo.has(pid)) memo.set(pid, !barred(p) && (inRoot(p.cwd) || owned(p.ppid, depth + 1)));
    return memo.get(pid);
  };
  const isBrowser = (p) => BROWSER_EXE.test(p.cmd) && BROWSER_FLAG.test(p.cmd);
  const candidates = new Set([...procs.values()].filter((p) => owned(p.pid) && (p.ports.length || isBrowser(p))).map((p) => p.pid));
  // A tree's top: up through candidates (a browser's helpers, a server's workers), then through owned
  // launchers that exist only to run it (one child each: npx → pnpm → vite, a background shell).
  const tops = new Set();
  for (const pid of candidates) {
    let top = pid;
    while (candidates.has(procs.get(top).ppid)) top = procs.get(top).ppid;
    for (let up = procs.get(top).ppid; owned(up) && (kids.get(up) ?? []).length === 1; up = procs.get(up).ppid) top = up;
    tops.add(top);
  }
  const subtree = (pid, acc = []) => {
    const p = procs.get(pid);
    if (!p || barred(p) || acc.includes(pid)) return acc;
    acc.push(pid);
    for (const k of kids.get(pid) ?? []) subtree(k, acc);
    return acc;
  };
  const trees = [];
  const covered = new Set();
  // Outermost tops first, so a top inside another tree folds into it.
  const depthOf = (pid) => { let d = 0; for (let p = procs.get(pid); p && d < 200; p = procs.get(p.ppid)) d++; return d; };
  for (const top of [...tops].sort((a, b) => depthOf(a) - depthOf(b))) {
    if (covered.has(top)) continue;
    const pids = subtree(top);
    pids.forEach((p) => covered.add(p));
    const members = pids.map((p) => procs.get(p));
    const ports = [...new Set(members.flatMap((p) => p.ports))];
    const lead = members.find((p) => candidates.has(p.pid)) ?? members[0];
    trees.push({
      top, pids, ports, lead: lead.pid,
      browser: members.some(isBrowser) && !members.some((p) => p.ports.length && !isBrowser(p)),
      dev: roots.some((r) => r.port && ports.includes(r.port) && inside(lead.cwd ?? "", r.dir)),
      cwd: lead.cwd, cmd: lead.cmd, age: age(procs.get(top).etime),
    });
  }
  return { trees, procs };
}

const describe = (t) => {
  const cmd = t.cmd.length > 70 ? t.cmd.slice(0, 67) + "…" : t.cmd;
  const what = t.browser ? "test browser" : `port ${t.ports.join(",") || "-"}`;
  const extra = t.pids.length > 1 ? ` (+${t.pids.length - 1} processes)` : "";
  return `pid ${t.lead}  ${what}  up ${t.age}  in ${t.cwd}  ${cmd}${extra}${t.dev ? "  [the job's dev server]" : ""}`;
};

/** Map pid → command line now (one ps call), to make sure a pid is still the same program. */
function commands() {
  const text = out("ps", ["-A", "-ww", "-o", "pid=,command="]) ?? "";
  return new Map(text.split("\n").map((l) => /^\s*(\d+)\s(.*)$/.exec(l)).filter(Boolean).map((m) => [+m[1], m[2].trim()]));
}

/** Alive, non-zombie pids among `pids` (one ps call). */
function alive(pids) {
  const text = out("ps", ["-A", "-o", "pid=,stat="]) ?? "";
  const live = new Set(text.split("\n").map((l) => l.trim().split(/\s+/)).filter(([, s]) => s && !s.startsWith("Z")).map(([p]) => +p));
  return pids.filter((p) => live.has(p));
}
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const signal = (pids, sig) => pids.forEach((p) => { try { process.kill(p, sig); } catch { /* already gone */ } });
function waitGone(pids, ms) {
  const end = Date.now() + ms;
  let left = alive(pids);
  while (left.length && Date.now() < end) { sleep(100); left = alive(left); }
  return left;
}

/**
 * Stops the servers and test browsers the given folders own (the job's dev server only with all).
 * Prints one line per tree with `prefix` (`quiet`: nothing when there is nothing to stop). Returns { stopped: [trees], left: [pids], error, refused }.
 */
export function stopServers(folders, { all = false, prefix = "servers:", quiet = false } = {}) {
  const checked = checkRoots(folders);
  if (checked.refused) { console.log(`${prefix} ${checked.refused}`); return { refused: checked.refused, stopped: [], left: [] }; }
  const s = scan(checked.roots, checked.protect);
  if (s.error) { console.log(`${prefix} cannot inspect processes on this system (${s.error}), so nothing was stopped`); return { error: s.error, stopped: [], left: [] }; }
  const targets = s.trees.filter((t) => all || !t.dev);
  for (const t of s.trees.filter((t) => !targets.includes(t))) console.log(`${prefix} kept ${describe(t)}`);
  if (!targets.length) { if (!quiet) console.log(`${prefix} nothing to stop in ${checked.roots.map((r) => r.dir).join(", ")}`); return { stopped: [], left: [] }; }
  const pids = targets.flatMap((t) => t.pids);
  const cmdOf = new Map(pids.map((p) => [p, s.procs.get(p).cmd]));
  // A signal goes only to a process that is still the same program (a freed pid may be reused).
  const same = (list) => { const now = commands(); return list.filter((p) => now.get(p) === cmdOf.get(p)); };
  signal(same(pids), "SIGTERM");
  let left = waitGone(pids, GRACE_MS);
  if (left.length) {
    signal(same(left), "SIGKILL");
    left = waitGone(left, KILL_WAIT_MS);
  }
  for (const t of targets) console.log(`${prefix} stopped ${describe(t)}`);
  if (left.length) console.log(`${prefix} still running after KILL: ${left.join(", ")}`);
  return { stopped: targets, left };
}

function main(argv) {
  const verb = argv[0];
  const all = argv.includes("--all");
  const unknown = argv.slice(1).filter((a) => a.startsWith("-") && a !== "--all");
  if (!["list", "stop", "check"].includes(verb) || unknown.length) {
    console.log("usage: node harness/verify/servers.mjs <list|stop|check> [--all] [folder …]");
    return 2;
  }
  let folders = argv.slice(1).filter((a) => a !== "--all");
  if (!folders.length) folders = [git(path.dirname(fileURLToPath(import.meta.url)), "rev-parse", "--show-toplevel") ?? process.cwd()];
  if (verb === "stop") {
    const r = stopServers(folders, { all });
    return r.refused ? 2 : r.error ? 3 : r.left.length ? 1 : 0;
  }
  const checked = checkRoots(folders);
  if (checked.refused) { console.log(`servers: ${checked.refused}`); return 2; }
  const s = scan(checked.roots, checked.protect);
  if (s.error) { console.log(`servers: cannot inspect processes on this system (${s.error})`); return 3; }
  const where = checked.roots.map((r) => r.dir).join(", ");
  if (verb === "list") {
    if (!s.trees.length) console.log(`servers: none running in ${where}`);
    for (const t of s.trees) console.log(`servers: ${describe(t)}`);
    return 0;
  }
  const left = s.trees.filter((t) => !t.dev);
  if (!left.length) { console.log(`servers: none left running in ${where}`); return 0; }
  for (const t of left) console.log(`servers: left running: ${describe(t)}`);
  console.log(`servers: stop them with: node harness/verify/servers.mjs stop ${folders.join(" ")}`);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));

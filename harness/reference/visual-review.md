# Visual review

Read on demand: when a task changes what a learner sees, or the owner must compare variants.

- **Preview link.** Vercel builds a preview of every push. After a push,
  `bash <worktree>/harness/verify/preview-url.sh` prints the preview for the worktree's
  commit ("pending" while it builds). Give the owner that link plus the exact screen and step to
  look at (route + step).
- **No preview** (it prints "none": no deployment, or no GitHub): it then prints the fallback, the
  job worktree's dev server, `http://localhost:<port>/` on this computer and
  `http://<network address>:<port>/` for another device on the same network (`serve.sh` listens
  on the network). Send those; start `serve.sh` first if it says the server isn't running.
- **Try-out:** any job that changes what a learner sees or does ends with that link, the screens,
  and "Looks right?" before the pull request (`harness/reference/asking.md`).
- **Screenshots** are for you and the inspector, not the owner:
  `node <worktree>/harness/verify/shots.mjs <label> <moments.json>` writes 3 themes × desktop and
  phone into `<OS temp folder>/graphisual-harness/<worktree-name>/shots/<label>/` and prints that path. Keep a small moments file per task in the agent's
  scratch folder; look at every theme on both devices.
- **Variants** to compare go in the app as a dev-only route, live and working, with real components
  and themes, shown on previews but not in production (the `/rework-lab` + `__REWORK_LAB__` pattern
  in `vite.config.ts` and `src/App.tsx`, flag from `VERCEL_ENV`). Never a Claude artifact or static
  mock-up; static restyles of one layout don't count as variants.
- **Visual questions always wait** for the owner's answer; silence is never approval.

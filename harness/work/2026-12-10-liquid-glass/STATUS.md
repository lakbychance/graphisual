# Status: liquid-glass

Resume card: a new session resumes from this file and DECISIONS.md alone. Keep it under ~60 lines;
roll older log rows into the "Earlier" line.

- **Goal:** An experimental "Liquid" theme with the real Liquid Glass feel (the glass kit's lens that bends what is behind it, swelling and spring motion), folded into our theming engine if possible, "while ensuring neither the app behaviour breaks nor the Liquid Glass fidelity".
- **Size:** large. Started 2026-12-10 from origin/main @ 272af24 on branch `work/liquid-glass`.
- **Current task:** Phase 1, Glass lab.
- **Criteria:** in PLAN.md, under the task.
- **Next step:** builder for Glass lab, then inspector, then the owner checkpoint on the preview link.
- **Pull request:** none yet.
- **Decisions:** all in DECISIONS.md, the one list (pending entries there are the open owner
  questions); this card keeps no copy.
- **Notes:** a frosted-only mock (CSS tokens injected in a headless browser on the live site) was shown first; the owner rejected frosted-only as not the real glass experience.

## Log (one line per row)
- Earlier: (none yet)

| Date | Task | Result | Commit | Note |
|---|---|---|---|---|
| 2026-12-10 | Foundations | PASS (1st inspection) | 37d21d4 | rare: Tungsten playground draws a sub-pixel differently on some runs since the toolkit update (dev page only); polish: control library +5.5 KB gzip; kit styles excluded from app CSS until Liquid loads its own stylesheet; two lint rules relaxed for the kit folder only |

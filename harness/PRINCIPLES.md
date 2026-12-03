# Principles

What Graphisual is for, and the taste every change must keep. Read before any job.

## The goal

Graphisual is an app you *learn with*, not just *watch*, without losing the polish. (The 2026-11
rework made that turn; see `work/2026-11-rework/`.) The research is blunt: watching an animation is
about as good as no animation (Naps et al. 2002; Hundhausen et al. 2002). Learning comes from doing —
predicting, and running the algorithm yourself with feedback (TRAKLA2, OpenDSA, Tilanterä et al.
2024–25). See `work/2026-11-rework/RESEARCH.md`.

## Product rules

1. **The canvas teaches first.** New information goes onto the graph (badges, edge states, arrows)
   before it goes into a panel. A focused view beats a busy one (Saraiya et al. 2004).
2. **One secondary surface at a time.** Narration + pseudocode + state live in one panel (the
   notebook). Never stack code, queue, table and log side by side.
3. **Emphasise only what changed this step.** Everything else is quiet.
4. **The step is the unit.** Motion is a short transition between discrete steps, never a continuous
   film (Tversky et al. 2002).
5. **Learner-paced.** Auto-play exists, but stepping, scrubbing and the detail switch
   (Overview / Every edge) are first-class.
6. **Ask sparingly.** Prediction prompts only at decisive moments, never every step.
7. **Never mark a correct answer wrong.** If two choices are equally valid (ties), accept both and
   follow the learner's choice.
8. **Curated examples before free drawing.** Each algorithm ships scenarios that show where it shines
   and where it breaks.
9. **One engine.** The app and the landing pages run the same event engine. No second frame builder.

## Taste (carried over from the owner's past feedback)

- The app UI runs on `@ui-sdk/react` primitives in `src/components/ui-sdk/`. Themes are pure token
  sets in `src/theme/tokens.css`: Paper (light), Anodized/Tungsten (dark), Blueprint. **Token-only:**
  no theme-scoped selectors, and one theme's details never leak into another.
- The owner prefers **restraint over skeuomorphic depth**. "More dimensions isn't necessary." Natural,
  not ornamental.
- When the owner reviews UI, it is **in the app as a dev-only route** (patterns: `/theme-playground`
  in `src/App.tsx`, and `/rework-lab`, shown on previews only through the `__REWORK_LAB__` build
  flag from `VERCEL_ENV`), using real components and themes — **not** a Claude artifact, not static
  mock-ups. Variants must be live and working. Static restyles of the same layout don't count as
  variants. Be ambitious.
- The landing pages (`src/landing/`, "Instrument" design, pinned stage) were approved after many
  rounds. Their design is **not** up for change unless the owner asks. They must keep working
  (prerendered + hydrated via `plugins/vite-plugins/prerender.ts`); a broken landing page is a
  regression, always fixed before moving on.
- Mobile matters: the owner reviews from a phone.
- **Small screens: limit, don't work around.** When a feature crowds or breaks on a phone, first
  propose limiting it there (show it only on roomy screens, cap the graph size, leave it out) rather
  than building size-by-size layout workarounds. The owner said so twice (D69 extras only on roomy
  screens; D71 phones hold up to 15 nodes: "We then don't need to think of such workarounds"), and
  followed it in D79, D82 and D89. Repeated inspection failures came from squeezing extras into
  small screens; a calm phone beats feature parity.
- Copy: plain, short, no full stops in hints (existing convention in `inputStepHints`).

## What is deliberately out of scope

Unless the owner reopens it: lecture slides inside the app (landing pages do that job), accounts/progress tracking, an AI chat,
user-written code with tracers, a 3D view (dropped by the owner, D75).

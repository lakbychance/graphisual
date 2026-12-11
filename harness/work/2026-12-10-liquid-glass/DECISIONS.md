# Decisions: liquid-glass

This job's owner decisions, one dated line each, with no numbers: the one list of them (the resume
card keeps no copy). Status: answered, assumed (reversible) or pending (an open owner question). At
job close, promote decisions that outlive the job into STANDING.md (one dated line each; owner
rules for future work only, never facts about one computer or copy) and prune the lines they
supersede.

Entry format (one line): `- <date> · <short title>: <status>. <question, answer, what a learner sees>`

- 2026-12-10 · Real glass, not frosted-only: answered. The owner wants the kit's real glass (lens refraction, swelling, springs) on an experimental branch, modified if needed to fit our theming engine, without breaking app behaviour or glass fidelity.
- 2026-12-10 · Plan approved: answered. Phase 1 a hidden glass test bench (/liquid-lab) the owner tries, then phase 2 Liquid as a full theme; other themes untouched.
- 2026-12-10 · Liquid is dark only: answered. One dark, smoky glass look, not following the device's light/dark setting.
- 2026-12-10 · Landing pages keep their look under Liquid: answered. Liquid applies to the app only.
- 2026-12-10 · Phase 1 approved: answered. The owner tried /liquid-lab on the dev server: it feels like the real Liquid Glass; go to Phase 2.
- 2026-12-10 · Clear glass: answered. Bars stay fully clear like the kit (most bending; a node label may sit behind a button's words now and then), not smoked.
- 2026-12-10 · Pull kept: answered. Pressing a glass bar and dragging away stretches the bar after the finger and springs back, as in the kit.
- 2026-12-10 · Liquid only on previews during Phase 2: assumed (reversible). The Settings entry exists on the dev server and previews only until the owner decides at the Phase 2 checkpoint whether Liquid ships.
- 2026-12-10 · Landing pages under Liquid: assumed (follows the answered "keep as they are"). Where a landing page follows the saved theme, Liquid shows it as Tungsten (dark), its approved dark look.
- 2026-12-10 · iPhone smoothness before Phase 2: answered. The owner found the lab laggy on an iPhone (pressing the bars, and everything), better but still laggy as an optimised build; fixing it comes before Phase 2.
- 2026-12-10 · iPhone smoothness accepted, glow kept: answered. After the speed fix (glass reuses one picture of the page instead of re-photographing it every frame, re-drawing only the neighbouring bar while one is pressed) the owner found the lab smooth on the iPhone; the glow a pressed bottom bar casts on the bars above it stays.
- 2026-12-11 · Liquid backdrop look: answered. The cooler look: a deep cool near-black canvas, bright iPhone-like signal colours on nodes, plain (not small-capital) lettering; not Tungsten's warm graphite underneath the glass.
- 2026-12-11 · Borrowed controls match the kit exactly: answered. Every control taken from the glass kit (slider, buttons, tab switch, switch, menus and the rest) must look and behave exactly as on the kit's own demo site: same optics, same press, drag and spring motion, same states. Our wrappers may only add what the app needs (labels, keyboard, accessible names) without changing the glass.
- 2026-12-11 · Liquid sounds: answered. Liquid makes a soft click like Tungsten's, so the Sound switch means the same in every theme.
- 2026-12-11 · Liquid highlight colour blue: assumed (part of the answered cooler look; reversible). Liquid's accent is blue where Tungsten's is amber; judged again at the Phase 2 checkpoint.
- 2026-12-11 · Edge reflection like the kit: answered. The glass edge's reflection of its surroundings behaves exactly as the kit's normal setting: nodes moving under a bar don't light up its edge (our backdrop hook no longer retakes the edge picture after the board settles). The refraction through the glass still follows the graph live. Found that the jumpy glow was not from the iPhone speed fix but from our backdrop hook (since the glass lab).
- 2026-12-11 · Edge reflection tried: answered. The owner tried the kit-like edge on the dev server: "it works well".
- 2026-12-11 · One try-out for the whole theme: answered. The owner doesn't want to try the in-between fixes (e.g. the long-press and edge-menu selection fix); the next owner try-out is the complete Liquid theme with every control in glass, at the Phase 2 checkpoint.

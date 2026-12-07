# Plan: notebook-steps

Owner (2026-12-06, with phone screenshots of a Dijkstra run): the phone Notebook sheet stays as tall
as the run's longest step, so short steps sit in empty space; and a long step ("5 → 13 costs 8: 2 +
8 = 10 is no better than 6, so 13 keeps 6; 5 → 8 …") is hard to read in one flow. Owner chose: plan
a "headline plus one road per line" layout and build 2–3 live versions to compare on a phone.

At the end a learner sees each step as a short headline (what changed) with the roads it checked
listed one per line, sums lined up, the ones that changed something lit and the rest quiet; the
phone sheet stays small and steady. Landing pages are untouched (they use their own messages).

## Phase 1: Step parts and live versions in the lab (nothing in the app changes)

- **Step parts from the engine.** Alongside today's sentence (unchanged), the engine gives each
  step as parts: a headline (the step's change, or its start/answer line) and a list of check lines,
  one per road (or per merged parallel road / Bellman-Ford skip group), each with its sum and result
  and a flag for "changed something" vs "no change".
  - *Acceptance:* for all 11 algorithms on their standard graphs and the ~200 seeded random graphs,
    the parts name every node, road and sum the sentence names (checked as a rule check); today's
    sentences and the 11 golden narration files are byte-identical; each golden file gains the parts
    transcript for its standard run (the golden diff is quoted to the owner in words); headlines fit
    2 lines at 16px on a 360px-wide phone in ≥99% of steps of graphs up to 15 nodes.
- **Three live versions in the lab** (preview-only test page), each on the real Notebook, phone
  sheet and desktop panel, in all three themes:
  - *A, Receipt:* the sheet low shows only the headline; pulled up, the list of roads below it;
    desktop shows both.
  - *B, Headline + tally:* the sheet low shows the headline and one quiet line ("checks 6 roads,
    none shorter"); tapping it opens the list in place.
  - *C, Fit each step:* headline and list always shown; the sheet fits each step (the graph may
    shift), capped at 40% of the screen with the list scrolling.
  - *Acceptance:* on an upright phone (390×844 and 375×667) and a sideways one (844×390), on the
    owner's screenshot graph and a 6-node graph: in A and B the low sheet is at most 3 lines of text
    tall on every step, with at most 1 empty line under the shortest step; the list's sums line up in
    columns; a road that lowered a distance is lit, the rest quiet; screen readers read the whole
    step; nothing overlaps the step bar or the graph's current change; full smoke passes.

Checkpoint: the owner opens the lab on their phone, steps through the same Dijkstra run in A, B and
C, and picks one (or asks for changes). Visual question: it waits for the owner.

## Phase 2: The chosen version in the app

- **Notebook shows steps as headline + list.** Tally (owner's pick, 2026-12-07) replaces the sentence in the app's
  Notebook on phones and bigger screens; Run it's turn prompts and step links keep working; the
  phone sheet's low height is set by the run's longest headline, not its longest sentence.
  - *Acceptance:* as Phase 1's for the chosen version, now in the app; smoke flows that read the
    sentence check the headline and list instead (no flow removed); landing pages unchanged and their
    smoke flows pass; screenshots in 3 themes × desktop and phone reviewed.
- **No timeline slider on phones** (owner, 2026-12-07). Upright and sideways phones drop the
  Notebook's timeline slider; the step bar steps, jumps and counts. Bigger screens keep it.
  - *Acceptance:* on 390×844, 375×667 and the same widths with the address bar showing (about 110px
    shorter), and sideways 844×390: with Tally's list open on the dense 15-node run, nothing in the
    sheet is cut off (headline, tally, list, Code/State tabs and Copy link all reachable); no slider
    on phones; roomy screens unchanged; smoke flows about phone timeline marks updated with this
    decision (the owner's yes).
- **Standing rules updated** with the owner's yes: "one sentence per step", "checks that change
  nothing are named in their step's sentence" and the phone sheet's fixed low height are reworded
  to the new layout.

Checkpoint: the owner tries the app on their phone and desktop ("Looks right?"); then the pull
request.

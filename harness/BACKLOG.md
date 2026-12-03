# Backlog

Open follow-ups that the owner has agreed to leave for later, plus the rare corner cases and polish
that inspectors listed for the owner instead of failing a task. Any session can pick one up as a
job with `/work`; doing so, or dropping one, is the owner's call. When a job finishes an item,
remove it here in that job's pull request. (D123)

## Agreed for later

- **L.2: Tidy spreads only the crowded part (D103).** When part of a drawing is crowded, Tidy spreads
  just that cluster and leaves far-off nodes where they were drawn, so the view stays near full size.
  Today the whole drawing grows evenly, up to twice its size (D93).
- **L.3: start-only landing pages start the run by themselves (D116).** On the BFS, DFS, Prim's and
  cycle detection pages, "Open in app" starts the run from the page's start node, instead of waiting
  for a tap on a start node.
- **L.4: an algorithm's own graph fits on upright phones (D117).** Links of the form
  `/?algorithm=<name>` open zoomed to show the whole graph on an upright phone, instead of at 100%.

## Rare corner cases (listed for the owner, not failures)

- **Tidy, hidden node:** about 4 in 100 piles of stacked nodes keep one node hidden behind another
  when other nodes sit close by.
- **Tidy, small sideways phones:** on 640×360 sideways phones, some piles keep nodes touching.
- **Generate pop-up at 640×360 sideways:** the "Edge density" label is cut off, and the Weighted
  boxes sit below the fold (you scroll to reach them).

## Polish (from the 5.8 landing follow-ups)

- Landing page graphs re-centre when a phone's address bar shows or hides.
- FAQ wording on the A* and topological sort pages says "visualizer" in places where the rest of
  the site says "app".

## Guard rough edges (H.2 inspection, all rare; GitHub branch protection on `main` is the real backstop)
- `--fix` / `-u` run with `pnpm --dir <job>` or a job path while the shell is still in the owner's copy are wrongly blocked (a `cd <job> &&` works).
- A quoted `>` (e.g. `grep ">" README.md`) in the owner's copy is read as a redirect and blocked.
- A `<<` inside double quotes or `$((…))` can hide the rest of a multi-line command from the guard.
- Not caught in the owner's copy: `echo x>file` (no space), `/usr/bin/env git …`, `git -C <dir> --work-tree=. …`, `>|`, `unlink`, `truncate`, `dd of=`, `install`, `rsync`.
- `cd "$VAR" && …` with an unexpanded variable is wrongly blocked (literal paths work).

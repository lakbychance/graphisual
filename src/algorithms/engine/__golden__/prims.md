# Prim's

## Standard graph

From A. Edges: A–B 4, A–C 2, C–B 1, B–D 5, C–E 9, D–E 2, D–F 3, E–F 6

 1. Start the tree at A, at cost 0; every other node is unreached (∞) for now
 2. A is the cheapest node in the queue, at 0, so it joins the tree first
 3. A → B costs 4, which beats ∞, so B joins the queue at 4
 4. A → C costs 2, which beats ∞, so C joins the queue at 2
 5. C is the cheapest node in the queue, at 2, so it joins the tree through A
 6. C → A: A is already in the tree, so skip it; C → B costs 1, which beats 4, so B's cost drops to 1
 7. C → E costs 9, which beats ∞, so E joins the queue at 9
 8. B is the cheapest node in the queue, at 1, so it joins the tree through C
 9. B → A: A is already in the tree, so skip it; B → C: C is already in the tree, so skip it; B → D costs 5, which beats ∞, so D joins the queue at 5
10. D is the cheapest node in the queue, at 5, so it joins the tree through B
11. D → B: B is already in the tree, so skip it; D → E costs 2, which beats 9, so E's cost drops to 2
12. D → F costs 3, which beats ∞, so F joins the queue at 3
13. E is the cheapest node in the queue, at 2, so it joins the tree through D; E → C: C is already in the tree, so skip it; E → D: D is already in the tree, so skip it; E → F costs 6, which does not beat 3, so F keeps 3
14. F is the cheapest node in the queue, at 3, so it joins the tree through D; F → D: D is already in the tree, so skip it; F → E: E is already in the tree, so skip it
15. The queue is empty, so the tree is done: A – C, C – B, B – D, D – E and D – F, total weight 13

## Disconnected graph

From A. Edges: A–B 4, A–C 2, C–B 1, D–E 2, D–F 3, E–F 6

 1. Start the tree at A, at cost 0; every other node is unreached (∞) for now
 2. A is the cheapest node in the queue, at 0, so it joins the tree first
 3. A → B costs 4, which beats ∞, so B joins the queue at 4
 4. A → C costs 2, which beats ∞, so C joins the queue at 2
 5. C is the cheapest node in the queue, at 2, so it joins the tree through A
 6. C → A: A is already in the tree, so skip it; C → B costs 1, which beats 4, so B's cost drops to 1
 7. B is the cheapest node in the queue, at 1, so it joins the tree through C; B → A: A is already in the tree, so skip it; B → C: C is already in the tree, so skip it
 8. The queue is empty, so the tree is done: A – C and C – B, total weight 3; D, E and F cannot be reached from A, so the tree leaves them out

## Parallel edges

From A. Edges: A–B 6, A–B 9, A–B 5, A–C 1, C–B 1, C–B 9

 1. Start the tree at A, at cost 0; every other node is unreached (∞) for now
 2. A is the cheapest node in the queue, at 0, so it joins the tree first
 3. A → B costs 6, which beats ∞, so B joins the queue at 6
 4. A → B costs 9, which does not beat 6, so B keeps 6; another A → B edge costs 5, which beats 6, so B's cost drops to 5
 5. A → C costs 1, which beats ∞, so C joins the queue at 1
 6. C is the cheapest node in the queue, at 1, so it joins the tree through A
 7. C → A: A is already in the tree, so skip it; C → B costs 1, which beats 5, so B's cost drops to 1; another C → B edge costs 9, which does not beat 1, so B keeps 1
 8. B is the cheapest node in the queue, at 1, so it joins the tree through C; 3 B → A edges: A is already in the tree, so skip them; two B → C edges: C is already in the tree, so skip them
 9. The queue is empty, so the tree is done: A – C and C – B, total weight 2

## Parallel edges that cost the same

From A. Edges: A–B 3, A–C 1, C–B 9, C–B 9, C–D 1, C–D 4, C–D 4

 1. Start the tree at A, at cost 0; every other node is unreached (∞) for now
 2. A is the cheapest node in the queue, at 0, so it joins the tree first
 3. A → B costs 3, which beats ∞, so B joins the queue at 3
 4. A → C costs 1, which beats ∞, so C joins the queue at 1
 5. C is the cheapest node in the queue, at 1, so it joins the tree through A
 6. C → A: A is already in the tree, so skip it; two C → B edges cost 9, which do not beat 3, so B keeps 3; C → D costs 1, which beats ∞, so D joins the queue at 1; two more C → D edges cost 4, which do not beat 1, so D keeps 1
 7. D is the cheapest node in the queue, at 1, so it joins the tree through C; 3 D → C edges: C is already in the tree, so skip them
 8. B is the cheapest node in the queue, at 3, so it joins the tree through A; B → A: A is already in the tree, so skip it; two B → C edges: C is already in the tree, so skip them
 9. The queue is empty, so the tree is done: A – C, C – D and A – B, total weight 5

## A long tree: counted, not named

From A. Edges: A–B 2, B–C 2, C–D 2, D–E 2, E–F 2, F–G 2, A–G 3

 1. Start the tree at A, at cost 0; every other node is unreached (∞) for now
 2. A is the cheapest node in the queue, at 0, so it joins the tree first
 3. A → B costs 2, which beats ∞, so B joins the queue at 2
 4. A → G costs 3, which beats ∞, so G joins the queue at 3
 5. B is the cheapest node in the queue, at 2, so it joins the tree through A
 6. B → A: A is already in the tree, so skip it; B → C costs 2, which beats ∞, so C joins the queue at 2
 7. C is the cheapest node in the queue, at 2, so it joins the tree through B
 8. C → B: B is already in the tree, so skip it; C → D costs 2, which beats ∞, so D joins the queue at 2
 9. D is the cheapest node in the queue, at 2, so it joins the tree through C
10. D → C: C is already in the tree, so skip it; D → E costs 2, which beats ∞, so E joins the queue at 2
11. E is the cheapest node in the queue, at 2, so it joins the tree through D
12. E → D: D is already in the tree, so skip it; E → F costs 2, which beats ∞, so F joins the queue at 2
13. F is the cheapest node in the queue, at 2, so it joins the tree through E
14. F → E: E is already in the tree, so skip it; F → G costs 2, which beats 3, so G's cost drops to 2
15. G is the cheapest node in the queue, at 2, so it joins the tree through F; G → F: F is already in the tree, so skip it; G → A: A is already in the tree, so skip it
16. The queue is empty, so the tree is done: 6 edges, total weight 12

## Directed edges

From A. Edges: A→B 3

The app says: Prim's MST needs an undirected graph, but A → B is one-way

## Standard graph, in parts

From A. Edges: A–B 4, A–C 2, C–B 1, B–D 5, C–E 9, D–E 2, D–F 3, E–F 6

 1. Start the tree at A, at cost 0; every other node is unreached (∞) for now
 2. A is the cheapest node in the queue, at 0, so it joins the tree first
 3. B joins the queue at 4
    + A → B   costs 4   now 4
 4. C joins the queue at 2
    + A → C   costs 2   now 2
 5. C is the cheapest node in the queue, at 2, so it joins the tree through A
 6. B's cost drops from 4 to 1
    · C → A             already in the tree, skipped
    + C → B   costs 1   now 1
 7. E joins the queue at 9
    + C → E   costs 9   now 9
 8. B is the cheapest node in the queue, at 1, so it joins the tree through C
 9. D joins the queue at 5
    · B → A             already in the tree, skipped
    · B → C             already in the tree, skipped
    + B → D   costs 5   now 5
10. D is the cheapest node in the queue, at 5, so it joins the tree through B
11. E's cost drops from 9 to 2
    · D → B             already in the tree, skipped
    + D → E   costs 2   now 2
12. F joins the queue at 3
    + D → F   costs 3   now 3
13. E is the cheapest node in the queue, at 2, so it joins the tree through D
    · E → C             already in the tree, skipped
    · E → D             already in the tree, skipped
    · E → F   costs 6   keeps 3
14. F is the cheapest node in the queue, at 3, so it joins the tree through D
    · F → D   already in the tree, skipped
    · F → E   already in the tree, skipped
15. The queue is empty, so the tree is done, total weight 13
    A – C, C – B, B – D, D – E and D – F

# A*

## Standard graph: the one the app opens with

From A to G. Edges: A–B 3, A–C 3, A–D 4, A–E 4, B–D 7, C–E 7, D–F 4, E–F 3, F–G 3

Nodes at A (-160, 0), B (-320, -160), C (-320, 160), D (0, -160), E (0, 160), F (160, 0), G (320, 0)

 1. Guess each node's remaining cost to G (its h) from its straight-line distance, scaled down so no guess overshoots
 2. Start at A with g 0, so f = 0 + 6 = 6; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 6 = 6, so take it; its g is final
 4. A → B costs 3: 0 + 3 = 3 beats ∞, so B joins the queue with g 3, f = 3 + 8 = 11
 5. A → C costs 3: 0 + 3 = 3 beats ∞, so C joins the queue with g 3, f = 3 + 8 = 11
 6. A → D costs 4: 0 + 4 = 4 beats ∞, so D joins the queue with g 4, f = 4 + 4 = 8
 7. A → E costs 4: 0 + 4 = 4 beats ∞, so E joins the queue with g 4, f = 4 + 4 = 8
 8. D and E tie for lowest f at 8, so take D and make its g final
 9. D → A: A's g is already final, so skip it; D → B costs 7: 4 + 7 = 11 is no better than 3, so B keeps g 3; D → F costs 4: 4 + 4 = 8 beats ∞, so F joins the queue with g 8, f = 8 + 2 = 10
10. E has the lowest f in the queue, 4 + 4 = 8, so take it; its g is final
11. E → A: A's g is already final, so skip it; E → C costs 7: 4 + 7 = 11 is no better than 3, so C keeps g 3; E → F costs 3: 4 + 3 = 7 beats 8, so F's g drops to 7, f = 7 + 2 = 9
12. F has the lowest f in the queue, 7 + 2 = 9, so take it; its g is final
13. F → D: D's g is already final, so skip it; F → E: E's g is already final, so skip it; F → G costs 3: 7 + 3 = 10 beats ∞, so G joins the queue with g 10, f = 10 + 0 = 10
14. G has the lowest f in the queue, 10 + 0 = 10; it is the destination, so the search stops
15. Walk back from G to read the route: A → E → F → G, total distance 10; A* settled 5 nodes, Dijkstra would settle 7

## Standard graph, the tie steered to E

From A to G. Edges: A–B 3, A–C 3, A–D 4, A–E 4, B–D 7, C–E 7, D–F 4, E–F 3, F–G 3

Nodes at A (-160, 0), B (-320, -160), C (-320, 160), D (0, -160), E (0, 160), F (160, 0), G (320, 0)

Steered: takes A, E, then goes on as usual

 1. Guess each node's remaining cost to G (its h) from its straight-line distance, scaled down so no guess overshoots
 2. Start at A with g 0, so f = 0 + 6 = 6; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 6 = 6, so take it; its g is final
 4. A → B costs 3: 0 + 3 = 3 beats ∞, so B joins the queue with g 3, f = 3 + 8 = 11
 5. A → C costs 3: 0 + 3 = 3 beats ∞, so C joins the queue with g 3, f = 3 + 8 = 11
 6. A → D costs 4: 0 + 4 = 4 beats ∞, so D joins the queue with g 4, f = 4 + 4 = 8
 7. A → E costs 4: 0 + 4 = 4 beats ∞, so E joins the queue with g 4, f = 4 + 4 = 8
 8. D and E tie for lowest f at 8, so take E and make its g final
 9. E → A: A's g is already final, so skip it; E → C costs 7: 4 + 7 = 11 is no better than 3, so C keeps g 3; E → F costs 3: 4 + 3 = 7 beats ∞, so F joins the queue with g 7, f = 7 + 2 = 9
10. D has the lowest f in the queue, 4 + 4 = 8, so take it; its g is final; D → A: A's g is already final, so skip it; D → B costs 7: 4 + 7 = 11 is no better than 3, so B keeps g 3; D → F costs 4: 4 + 4 = 8 is no better than 7, so F keeps g 7
11. F has the lowest f in the queue, 7 + 2 = 9, so take it; its g is final
12. F → D: D's g is already final, so skip it; F → E: E's g is already final, so skip it; F → G costs 3: 7 + 3 = 10 beats ∞, so G joins the queue with g 10, f = 10 + 0 = 10
13. G has the lowest f in the queue, 10 + 0 = 10; it is the destination, so the search stops
14. Walk back from G to read the route: A → E → F → G, total distance 10; A* settled 5 nodes, Dijkstra would settle 7

## A zero-weight edge: every guess is 0, so it runs like Dijkstra's

From A to C. Edges: A–B 2, B–C 0, A–D 3, D–C 2

Nodes at A (-200, 0), B (0, -100), C (200, 0), D (0, 100)

 1. Guess each node's remaining cost to C (its h) from its straight-line distance, scaled down so no guess overshoots; B – C weighs 0, so the scale is 0, every guess is 0 and A* runs just like Dijkstra's
 2. Start at A with g 0, so f = 0 + 0 = 0; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 0 = 0, so take it; its g is final
 4. A → B costs 2: 0 + 2 = 2 beats ∞, so B joins the queue with g 2, f = 2 + 0 = 2
 5. A → D costs 3: 0 + 3 = 3 beats ∞, so D joins the queue with g 3, f = 3 + 0 = 3
 6. B has the lowest f in the queue, 2 + 0 = 2, so take it; its g is final
 7. B → A: A's g is already final, so skip it; B → C costs 0: 2 + 0 = 2 beats ∞, so C joins the queue with g 2, f = 2 + 0 = 2
 8. C has the lowest f in the queue, 2 + 0 = 2; it is the destination, so the search stops
 9. Walk back from C to read the route: A → B → C, total distance 2

## No route

From A to C. Edges: A→B 3, C→B 1

Nodes at A (-150, 0), B (0, 0), C (150, 0)

 1. Guess each node's remaining cost to C (its h) from its straight-line distance, scaled down so no guess overshoots
 2. Start at A with g 0, so f = 0 + 1 = 1; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 1 = 1, so take it; its g is final
 4. A → B costs 3: 0 + 3 = 3 beats ∞, so B joins the queue with g 3, f = 3 + 0 = 3
 5. B has the lowest f in the queue, 3 + 0 = 3, so take it; its g is final
 6. The queue is empty and C was never reached, so there is no route from A to C

The app says: Path is not possible for the given vertices.

## A negative edge

From A to D. Edges: A→B 2, A→C 5, C→B −4, B→D 1

Nodes at A (-150, 0), B (0, -100), C (0, 100), D (150, 0)

 1. Guess each node's remaining cost to D (its h) from its straight-line distance, scaled down so no guess overshoots; here every guess comes out 0, so A* runs just like Dijkstra's
 2. Start at A with g 0, so f = 0 + 0 = 0; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 0 = 0, so take it; its g is final
 4. A → B costs 2: 0 + 2 = 2 beats ∞, so B joins the queue with g 2, f = 2 + 0 = 2
 5. A → C costs 5: 0 + 5 = 5 beats ∞, so C joins the queue with g 5, f = 5 + 0 = 5
 6. B has the lowest f in the queue, 2 + 0 = 2, so take it; its g is final
 7. B → D costs 1: 2 + 1 = 3 beats ∞, so D joins the queue with g 3, f = 3 + 0 = 3
 8. D has the lowest f in the queue, 3 + 0 = 3; it is the destination, so the search stops
 9. Walk back from D to read the route: A → B → D, total distance 3

The app says: A* search needs no negative edges, but C → B weighs −4; Bellman-Ford handles them

## Start is the destination

From A to A. Edges: A–B 3

Nodes at A (0, 0), B (150, 0)

 1. Guess each node's remaining cost to A (its h) from its straight-line distance, scaled down so no guess overshoots
 2. Start at A with g 0, so f = 0 + 0 = 0; every other node is unreached (∞) for now
 3. A is both the start and the destination, so the search stops right away
 4. The route is just A, total distance 0

## Mixed edges: one-way and two-way

From A to C. Edges: A–B 3, B→C 2, A→D 2, D–C 4

Nodes at A (-150, 0), B (0, -100), C (150, 0), D (0, 100)

 1. Guess each node's remaining cost to C (its h) from its straight-line distance, scaled down so no guess overshoots
 2. Start at A with g 0, so f = 0 + 3 = 3; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 3 = 3, so take it; its g is final
 4. A → B costs 3: 0 + 3 = 3 beats ∞, so B joins the queue with g 3, f = 3 + 1 = 4
 5. A → D costs 2: 0 + 2 = 2 beats ∞, so D joins the queue with g 2, f = 2 + 1 = 3
 6. D has the lowest f in the queue, 2 + 1 = 3, so take it; its g is final
 7. D → C costs 4: 2 + 4 = 6 beats ∞, so C joins the queue with g 6, f = 6 + 0 = 6
 8. B has the lowest f in the queue, 3 + 1 = 4, so take it; its g is final
 9. B → A: A's g is already final, so skip it; B → C costs 2: 3 + 2 = 5 beats 6, so C's g drops to 5, f = 5 + 0 = 5
10. C has the lowest f in the queue, 5 + 0 = 5; it is the destination, so the search stops
11. Walk back from C to read the route: A → B → C, total distance 5

## The Weighted graph the app generates

From 1 to 12. Edges: 1→2 4, 1→5 2, 1→6 6, 2→3 3, 2→6 5, 2→7 9, 3→4 8, 3→7 4, 3→6 3, 4→8 3, 4→12 12, 5→6 7, 5→9 15, 5→10 8, 7→8 3, 7→11 4, 7→10 5, 8→12 5, 8→11 6, 9→10 12, 10→11 3, 11→12 2, 6→7 2, 6→10 6

Nodes at 1 (-294, -189), 2 (-126, -210), 3 (53, -168), 4 (263, -199), 5 (-315, 0), 6 (-105, -31), 7 (84, 21), 8 (294, -21), 9 (-262, 179), 10 (-52, 147), 11 (126, 210), 12 (315, 168)

 1. Guess each node's remaining cost to 12 (its h) from its straight-line distance, scaled down so no guess overshoots
 2. Start at 1 with g 0, so f = 0 + 7 = 7; every other node is unreached (∞) for now
 3. 1 has the lowest f in the queue, 0 + 7 = 7, so take it; its g is final
 4. 1 → 2 costs 4: 0 + 4 = 4 beats ∞, so 2 joins the queue with g 4, f = 4 + 5 = 9
 5. 1 → 5 costs 2: 0 + 2 = 2 beats ∞, so 5 joins the queue with g 2, f = 2 + 6 = 8
 6. 1 → 6 costs 6: 0 + 6 = 6 beats ∞, so 6 joins the queue with g 6, f = 6 + 4 = 10
 7. 5 has the lowest f in the queue, 2 + 6 = 8, so take it; its g is final
 8. 5 → 6 costs 7: 2 + 7 = 9 is no better than 6, so 6 keeps g 6; 5 → 9 costs 15: 2 + 15 = 17 beats ∞, so 9 joins the queue with g 17, f = 17 + 5 = 22
 9. 5 → 10 costs 8: 2 + 8 = 10 beats ∞, so 10 joins the queue with g 10, f = 10 + 3 = 13
10. 2 has the lowest f in the queue, 4 + 5 = 9, so take it; its g is final
11. 2 → 3 costs 3: 4 + 3 = 7 beats ∞, so 3 joins the queue with g 7, f = 7 + 4 = 11
12. 2 → 6 costs 5: 4 + 5 = 9 is no better than 6, so 6 keeps g 6; 2 → 7 costs 9: 4 + 9 = 13 beats ∞, so 7 joins the queue with g 13, f = 13 + 2 = 15
13. 6 has the lowest f in the queue, 6 + 4 = 10, so take it; its g is final
14. 6 → 7 costs 2: 6 + 2 = 8 beats 13, so 7's g drops to 8, f = 8 + 2 = 10; 6 → 10 costs 6: 6 + 6 = 12 is no better than 10, so 10 keeps g 10
15. 7 has the lowest f in the queue, 8 + 2 = 10, so take it; its g is final
16. 7 → 8 costs 3: 8 + 3 = 11 beats ∞, so 8 joins the queue with g 11, f = 11 + 1 = 12
17. 7 → 11 costs 4: 8 + 4 = 12 beats ∞, so 11 joins the queue with g 12, f = 12 + 1 = 13; 7 → 10 costs 5: 8 + 5 = 13 is no better than 10, so 10 keeps g 10
18. 3 has the lowest f in the queue, 7 + 4 = 11, so take it; its g is final
19. 3 → 4 costs 8: 7 + 8 = 15 beats ∞, so 4 joins the queue with g 15, f = 15 + 3 = 18; 3 → 7: 7's g is already final, so skip it; 3 → 6: 6's g is already final, so skip it
20. 8 has the lowest f in the queue, 11 + 1 = 12, so take it; its g is final
21. 8 → 12 costs 5: 11 + 5 = 16 beats ∞, so 12 joins the queue with g 16, f = 16 + 0 = 16; 8 → 11 costs 6: 11 + 6 = 17 is no better than 12, so 11 keeps g 12
22. 10 and 11 tie for lowest f at 13, so take 10 and make its g final; 10 → 11 costs 3: 10 + 3 = 13 is no better than 12, so 11 keeps g 12
23. 11 has the lowest f in the queue, 12 + 1 = 13, so take it; its g is final
24. 11 → 12 costs 2: 12 + 2 = 14 beats 16, so 12's g drops to 14, f = 14 + 0 = 14
25. 12 has the lowest f in the queue, 14 + 0 = 14; it is the destination, so the search stops
26. Walk back from 12 to read the route: 1 → 6 → 7 → 11 → 12, total distance 14

## The landing page's graph

From A to G. Edges: A–B 3, A–C 3, A–D 4, A–E 4, B–D 7, C–E 7, D–F 4, E–F 3, F–G 3

Nodes at A (-160, 0), B (-320, -160), C (-320, 160), D (0, -160), E (0, 160), F (160, 0), G (320, 0)

 1. Guess each node's remaining cost to G (its h) from its straight-line distance, scaled down so no guess overshoots
 2. Start at A with g 0, so f = 0 + 6 = 6; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 6 = 6, so take it; its g is final
 4. A → B costs 3: 0 + 3 = 3 beats ∞, so B joins the queue with g 3, f = 3 + 8 = 11
 5. A → C costs 3: 0 + 3 = 3 beats ∞, so C joins the queue with g 3, f = 3 + 8 = 11
 6. A → D costs 4: 0 + 4 = 4 beats ∞, so D joins the queue with g 4, f = 4 + 4 = 8
 7. A → E costs 4: 0 + 4 = 4 beats ∞, so E joins the queue with g 4, f = 4 + 4 = 8
 8. D and E tie for lowest f at 8, so take D and make its g final
 9. D → A: A's g is already final, so skip it; D → B costs 7: 4 + 7 = 11 is no better than 3, so B keeps g 3; D → F costs 4: 4 + 4 = 8 beats ∞, so F joins the queue with g 8, f = 8 + 2 = 10
10. E has the lowest f in the queue, 4 + 4 = 8, so take it; its g is final
11. E → A: A's g is already final, so skip it; E → C costs 7: 4 + 7 = 11 is no better than 3, so C keeps g 3; E → F costs 3: 4 + 3 = 7 beats 8, so F's g drops to 7, f = 7 + 2 = 9
12. F has the lowest f in the queue, 7 + 2 = 9, so take it; its g is final
13. F → D: D's g is already final, so skip it; F → E: E's g is already final, so skip it; F → G costs 3: 7 + 3 = 10 beats ∞, so G joins the queue with g 10, f = 10 + 0 = 10
14. G has the lowest f in the queue, 10 + 0 = 10; it is the destination, so the search stops
15. Walk back from G to read the route: A → E → F → G, total distance 10; A* settled 5 nodes, Dijkstra would settle 7

## The landing page's experiment: A – B weighs 0

From A to G. Edges: A–B 0, A–C 3, A–D 4, A–E 4, B–D 7, C–E 7, D–F 4, E–F 3, F–G 3

Nodes at A (-160, 0), B (-320, -160), C (-320, 160), D (0, -160), E (0, 160), F (160, 0), G (320, 0)

 1. Guess each node's remaining cost to G (its h) from its straight-line distance, scaled down so no guess overshoots; A – B weighs 0, so the scale is 0, every guess is 0 and A* runs just like Dijkstra's
 2. Start at A with g 0, so f = 0 + 0 = 0; every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 0 = 0, so take it; its g is final
 4. A → B costs 0: 0 + 0 = 0 beats ∞, so B joins the queue with g 0, f = 0 + 0 = 0
 5. A → C costs 3: 0 + 3 = 3 beats ∞, so C joins the queue with g 3, f = 3 + 0 = 3
 6. A → D costs 4: 0 + 4 = 4 beats ∞, so D joins the queue with g 4, f = 4 + 0 = 4
 7. A → E costs 4: 0 + 4 = 4 beats ∞, so E joins the queue with g 4, f = 4 + 0 = 4
 8. B has the lowest f in the queue, 0 + 0 = 0, so take it; its g is final; B → A: A's g is already final, so skip it; B → D costs 7: 0 + 7 = 7 is no better than 4, so D keeps g 4
 9. C has the lowest f in the queue, 3 + 0 = 3, so take it; its g is final; C → A: A's g is already final, so skip it; C → E costs 7: 3 + 7 = 10 is no better than 4, so E keeps g 4
10. D and E tie for lowest f at 4, so take D and make its g final
11. D → A: A's g is already final, so skip it; D → B: B's g is already final, so skip it; D → F costs 4: 4 + 4 = 8 beats ∞, so F joins the queue with g 8, f = 8 + 0 = 8
12. E has the lowest f in the queue, 4 + 0 = 4, so take it; its g is final
13. E → A: A's g is already final, so skip it; E → C: C's g is already final, so skip it; E → F costs 3: 4 + 3 = 7 beats 8, so F's g drops to 7, f = 7 + 0 = 7
14. F has the lowest f in the queue, 7 + 0 = 7, so take it; its g is final
15. F → D: D's g is already final, so skip it; F → E: E's g is already final, so skip it; F → G costs 3: 7 + 3 = 10 beats ∞, so G joins the queue with g 10, f = 10 + 0 = 10
16. G has the lowest f in the queue, 10 + 0 = 10; it is the destination, so the search stops
17. Walk back from G to read the route: A → E → F → G, total distance 10

## Standard graph: the one the app opens with, in parts

From A to G. Edges: A–B 3, A–C 3, A–D 4, A–E 4, B–D 7, C–E 7, D–F 4, E–F 3, F–G 3

Nodes at A (-160, 0), B (-320, -160), C (-320, 160), D (0, -160), E (0, 160), F (160, 0), G (320, 0)

 1. Guess each node's remaining cost to G (its h)
    From its straight-line distance, scaled down so no guess overshoots
 2. Start at A with g 0, so f = 0 + 6 = 6
    Every other node is unreached (∞) for now
 3. A has the lowest f in the queue, 0 + 6 = 6, so take it; its g is final
 4. B joins the queue with g 3, f = 3 + 8 = 11
    + A → B   0 + 3 = 3   now g 3
 5. C joins the queue with g 3, f = 3 + 8 = 11
    + A → C   0 + 3 = 3   now g 3
 6. D joins the queue with g 4, f = 4 + 4 = 8
    + A → D   0 + 4 = 4   now g 4
 7. E joins the queue with g 4, f = 4 + 4 = 8
    + A → E   0 + 4 = 4   now g 4
 8. D and E tie for lowest f at 8, so take D and make its g final
 9. F joins the queue with g 8, f = 8 + 2 = 10
    · D → A                already final, skipped
    · D → B   4 + 7 = 11   keeps g 3
    + D → F   4 + 4 = 8    now g 8
10. E has the lowest f in the queue, 4 + 4 = 8, so take it; its g is final
11. F's g drops from 8 to 7, f = 7 + 2 = 9
    · E → A                already final, skipped
    · E → C   4 + 7 = 11   keeps g 3
    + E → F   4 + 3 = 7    now g 7
12. F has the lowest f in the queue, 7 + 2 = 9, so take it; its g is final
13. G joins the queue with g 10, f = 10 + 0 = 10
    · F → D                already final, skipped
    · F → E                already final, skipped
    + F → G   7 + 3 = 10   now g 10
14. G has the lowest f, 10 + 0 = 10, and it is the destination, so the search stops
15. Walk back from G to read the route, total distance 10
    A → E → F → G; A* settled 5 nodes, Dijkstra would settle 7

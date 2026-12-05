# Gesture mode (webcam hand tracking) — research summary, 2026-11-29

Owner decision D77: not planned. Kept on file.

**Verdict:** don't add. At most a lab-only prototype after Phase 5. It can be built and runs on the
device, but it is less accurate and more tiring than mouse or touch, and adds little learning value
(same reasoning as dropping 3D, D75).

## Gesture set (if ever built)
- Point → move the ring
- Pinch tap → click: add a node / select / Run it pick / press a button
- Pinch hold + drag → move a node, pan, scrubber, steppers
- Draw an edge, one of:
  - thumb–middle pinch from node to node, or
  - pinch, hold still about 0.4 s until the ring fills, then drag
- Fist, or hand dropped → pause
- Optional: two-hand zoom

Everything else is done by pointing and pinching the on-screen controls. Rename and delete would
need a small chip by the selected node. Typing falls back to the keyboard. Phones and non-roomy
screens are excluded.

## Pointer
A ring of about 24 px, drawn with theme tokens:
- hollow while hovering;
- snaps onto the nearest target;
- shrinks as the pinch closes;
- filled while pressed;
- arc fills during hold-to-connect;
- gap when paused;
- dashed when tracking is unsure;
- fades when the hand is lost, with a "Show your hand" note.

## Accuracy and comfort
- One Euro smoothing.
- Pinch hysteresis.
- Freeze or rewind the pointer at pinch onset, against the "Heisenberg effect".
- Bubble-cursor snapping.
- Map the central 50–60% of the frame to the screen.

Limits:
- Mid-air pointing reaches under 75% of mouse throughput.
- Gorilla-arm fatigue.
- A missed Run it pick would be marked wrong (a truth risk).

## Tech
- `@mediapipe/tasks-vision` 1.2.3 (Apache-2.0) HandLandmarker, run in a Web Worker.
- About 11 MB on first use (7.8 MB model + 3.3 MB brotli wasm). Self-host it, lazy-load it, keep it
  out of the PWA precache.
- Hook it in as synthetic pointer events. Guard `setPointerCapture`.
- Snap using `GraphCanvas/HitTesting.ts`.
- Test by replaying recorded landmark JSON fixtures.

## Touch reading
Web pages only get two-finger scroll and pinch from trackpads. Touch already has tap, drag and
pinch. The suggested two-finger-tap undo was declined (D77).

## Key sources
- MediaPipe Hand Landmarker docs
- Casiez 1€ filter (CHI'12)
- Grossman bubble cursor (CHI'05)
- Wolf et al. Heisenberg effect (CHI'20)
- Dube et al. ISS'22
- SFU in-air pointing vs mouse
- Consumed Endurance (CHI'14)

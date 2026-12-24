# Liquid Glass (vendored)

From [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) at commit `bd3f621`,
MIT (see `LICENSE` in this folder). Only the parts Graphisual uses: the engine and its page
snapshot, the glass layer, button, button group, lens and tabs, popup, menu, dropdown menu,
popover, select, card (the menu's surface) and the canvas controls (switch, checkbox, range slider)
with their own glass runtime (its shader in `controls/glass/gl.ts`). Every file's header and its credits to the projects it ports from
are kept.

Changes from upstream (each forked file says so in its header, under the MIT line; the optics,
springs, light and cohesion constants are untouched):

- `dom-snapshot.ts`: an element can be painted by its owner instead (`setElementPainter`). Our
  graph's SVG is drawn by our own renderer as it is on screen, not as an image cached by its size.
  A canvas can be left out of every picture for a while (`hideFromPictures`; see the light under a
  press below).
- `glass-layer.tsx`:
  - Clear glass can be told that what lies behind it changed (`backdropChanged`), so it takes a new
    picture on its next frame instead of polling (`live`). What its rim mirrors of its
    surroundings is not taken again for it: only when the unmodified kit would (on mount, a new
    size, a re-read of sizes and colours), as the kit does without `live`.
  - Clear glass can read one picture of the page kept for all of it (`setPagePicture`, kept by
    `src/liquid/page-picture.ts`) instead of taking its own on every frame it moves. Other glass in
    its picture that it has not melted into is drawn on a copy of that picture, as its own picture
    held it (`withGlass`). `forgetPicture` lets go of a picture the owner no longer uses.
    `pageReader` (used by the layer and by the popup's two canvases) keeps that copy between
    frames: it is made again only when the shared picture is new (on the frame after the one
    that pictured the page again, not on top of it), what the glass reads has moved out of the
    copy, or other glass there has moved or been drawn differently (`glassIn`'s `changed`), and
    for the last of these at most one copy a frame across all glass. A glass whose box moves a
    little reads the copy it has from another place (`refraction.picture` is told which part of
    its canvas the glass bends and blurs the picture in, `partOf`; a popup's panel, which reads
    all of its box, has a copy that grows to hold the few px it sways over): nothing is copied or
    handed to the worker for it.
    A popup reads the shared picture too (its own group of pictures, `group`), where it took one
    of its own on every frame of its opening.
  - `glass-lens.tsx`: the lens's painter says whether what it painted differs from its last
    painting (the options' texts, colours and icons, written down as it paints); the engine
    keeps the lens's textures when it does not, so a switch hands the worker no new picture.
  - `lane/tally.ts` (new): counters for the tests, on with `?glassdebug` (`window.__glassTally`):
    pictures taken, copies made and why, pictures handed to the worker.
  - Changes existing code paths, not only adds hooks: the host is measured once a frame through
    the engine (`engine.rectOf`) in the lens and both painters, instead of
    `getBoundingClientRect` after the engine has written to the page; and its border
    (`clientLeft`, `clientTop`) is read with its size on a refresh, not on every frame.
- `engine.ts`:
  - `refraction.picture` (`SharedPicture`): a picture of the page shared by many glass, uploaded
    once per version; the shader's backdrop reads the glass's part of it (`uBackBox`, one changed
    line in the fragment shader). `forget` deletes a shared picture's texture.
  - Changes existing code paths: every visible host (and its canvas) is measured once a frame
    before the engine writes to the page (`snap`), and read from there (`rectOf`, `glassIn`); the
    pull (`restOf`, `stepPull`) uses that measurement instead of reading the host. The window's
    size is read only for a radial bend (`uRadial`).
  - `dispose` (through `disposeGlassEngine`): shuts the engine down when a page stops using glass
    (the Liquid theme switched off): its frame, every listener it added (one abort signal; this
    changes their options, `capture: true` where they took `true`), its two theme watchers and its
    lane (its worker and GPU). The next glass makes a new engine.
  - Changes an existing code path (`under`): a press inside a popup's surface written inside a
    glass's host (`data-glass-popup`, `data-glass-card`: a menu opened from a key of a bar) is not
    a press on that glass, as the kit's own popup, which lies outside its group, never is
    (`pressIn`): the pointer light, a button's flash and the pull ask it instead of `contains`.
  - `late` (called by `backdropChanged(true)`): while what lies behind the glass changes frame
    after frame (a node dragged under a bar), each frame is worked out at the end of the page's
    script for that frame (a ResizeObserver on a hidden element of the engine's own), not in the
    engine's animation frame callback, which can run before the page's own and show the board a
    frame old. Changes an existing code path: `frame` hands over to that observer while the
    backdrop moves, and takes the callback back one frame after it stops.
  - `pageReader`: while the board moves (`SharedPicture.live`), a copy for other glass is made on
    the same frame, not the next (the copy never caught up, and the glass stood still until the
    board rested); and glass whose only neighbours are at rest, 4 px or more away (`GlassIn.shows`,
    `WITH_GLASS_APART`), reads the shared picture itself for those frames.
  - `claim`: the host of glass that is pulled carries `data-glass-pull` (`touch-action: none`,
    one rule in GLASS_CSS), so a finger's drag on it is the pull's and not a scroll of the page.
    The pull's own code is untouched.
- `glass-popup.tsx`: the same for the popup's anchor (`pressIn`): a press in a surface written
  inside the anchor does not press it, and the pointer on that surface has left it. While open,
  its control says `lightless`, and the growing shape takes no light from it (see the light under
  a press below).
- Tempo: `quick` also times the motions the kit's own `QUICK` leaves at their made-with time
  (`QUICK_PACE`, `pace`, `paced` in `engine.ts`): the press and hover swell, a press's light and a
  button's flash, and the spring back after a pull run twice as fast; a lens's slide and lift, a
  switch's knob and a checkbox's fill 2.5 times (in place by 250 ms); a slider thumb's press as the
  swell. Damping is unchanged: the same path in less time. At `default` every one is as it was. A
  finger's drag (the lens's, the switch's, the slider's value, a pull while held) follows as it did.
  At `quick` a stretching surface (a select, a menu out of a toolbar) also starts back in the moment
  it closes and is gone by 200 ms (`QUICK_CLOSE_BY` in `glass-popup.tsx`; owner's decision,
  2026-12-11): its rewind skips only the opening's end within half a pixel of open (the kit also
  waits out the neck's last softness and every item's turn, a still pause of about 250 ms), and is
  played faster where it would take longer. This departs from the kit's own quick close on purpose.
  (2026-12-18, the owner's iOS look; replaces the 200 ms rewind just above for Liquid) At `quick` a
  menu closes back into the key that opened it, as iOS menus do (`HOME_CLOSE`, `homeEase`,
  `stepHome` in `glass-popup.tsx`): a stretching surface (a menu out of a toolbar, a select) goes
  from its own box to the key's box along one curve, slow for its first frames while its words go
  (`HOME_WORDS`, 40 ms: gone before the glass's edge reaches them), then quick, landing slowly in the key, in
  the bar, by 170 ms after the frame of the close (`homing`: no neck and no jolt on this way; the
  surface is drawn on its own canvas while it lies apart from the bar, and on both once it is in
  the bar, under the keys' labels). A growing surface (a menu out of a button, out of a tapped
  spot) keeps its own path into its control, timed on the same curve. Shut by a key (Escape, a
  choice made with Enter) it closes the same way; opened by a key it is still there at once.
  Opened again on the way, it carries on from where it is along the same way, its options coming
  in again in their turn. A surface on its way into its key whose bar's glass is handed to another
  key's popup (`ghost`) goes on into its key on its own canvas alone. The opening is unchanged.
  This changes existing code paths: those springs are read through `paced`/`pace` (in
  `glass-layer.tsx`, `glass-lens.tsx`, `glass-popup.tsx`, the canvas controls and their
  `runtime.ts`), and `glass-popup.tsx` is forked.
- The page's first glass (so that the Liquid theme can show all at once, `src/liquid/ready.ts`):
  - `lane/lane.ts` takes over a worker the page's head has already started (`window.__glassWorker`,
    see `plugins/vite-plugins/liquid-head.ts`) instead of starting its own, and
    `lane/glass.worker.ts` answers a second `init` without setting up twice.
  - A glass takes itself to be in view from its own box as it mounts (`inView` in `engine.ts`, used
    by `glass-layer.tsx` and the anchor in `glass-popup.tsx`) until its IntersectionObserver first
    answers: its first frame is drawn a frame sooner.
  - While the page is kept from view (`setGlassUnseen`), glass that has yet to draw is left out of
    what a rim mirrors (`undrawn`), so no rim shows a neighbour's CSS look.
  - A frame the lane drew for a glass that has since left its host no longer marks the host
    `data-glass-ready` (`glass-layer.tsx`, `glass-popup.tsx`).
  - `lane/lane.ts` no longer empties a canvas that is already off the page: the worker emptied it
    a frame before the page was seen without it (leaving Liquid showed a frame without glass).
  - The lane says when what it has drawn is on the screen (`glassOnScreen` in `lane/lane.ts`; the
    `shown` message of `lane/protocol.ts`, which `lane/glass.worker.ts` answers two of its own
    frames later): a worker's canvas reaches the screen after the page hears of the drawing.
  - A worker that never answers its first frame is given up after `MUTE` (600 ms, counted from
    when it has WebGPU ready; `lane/lane.ts`): the glass keeps its CSS look, and no host is marked
    `data-glass-ready` for a frame nobody drew. `noGlassLane` ends the lane, and a worker started
    early, where there is no glass. (2026-12-19) The wait is now `HUSH` (10 s from the lane's
    start, in place of `MUTE`), whatever the worker says meanwhile: a worker's script that came late
    (a change to Liquid), a first answer more than about half a second late, or a page busy for that
    long as the worker got ready, each lost the glass for the rest of the visit although it would
    have drawn. Only a refused or lost GPU, or no answer by then, gives the glass up; and a lane
    given up is not remembered past the visit to Liquid (`leaveGlassLane`): Liquid chosen again
    starts a new lane and worker.
  - `glass-lens.tsx`: a selection that changes without a slide (the lens unseen, or by key) has
    its colour read again once it has arrived, as after a slide (`recolour`). Read on its way, the
    lens kept the unselected colour, and repainted its labels on every later switch.
- The glass's lane (`lane/`, `gpu-backend.ts`, and the draw seam in `engine.ts`): the drawing runs
  in a worker, off the page's thread, with WebGPU. The kit's motion is untouched and stays on the
  page (its springs, swell, lens, pull, light, and every uniform). Liquid draws only this way (the
  owner's decision, 2026-12-14): the kit's WebGL drawing, on the page or in the worker, is gone, and
  where a worker cannot have WebGPU there is no glass (Liquid is then not offered:
  `src/liquid/support.ts`).
  - `gpu-backend.ts` (new): the glass's drawing on WebGPU. One device draws every glass straight
    into its own handed-over canvas (a WebGPU canvas), with the pictures shared on the GPU; the
    kit's shader is the same maths (`gpu-shader.ts`, made from `FRAGMENT` with naga). `VERTEX` and
    `FRAGMENT` stay in `engine.ts` as that source, unshipped. `board-gpu.ts` draws the board under
    pictures taken with the graph left out, from the graph's data (`src/liquid/board-data.ts`),
    for either renderer: the SVG graph from the graph's store, the Performance renderer's canvas
    from what it last drew (its zoom and pan as drawn, its hover; `canvasDrawn` in
    `useCanvasRenderLoop.ts`), so a canvas drag pictures nothing of the page. While a run shows
    its marks, or the canvas the line being drawn or a box being dragged out, a frame drawn
    before the theme's colours were read again (`cssVarGeneration`), or a zoom (from its first
    frame until the canvas draws again at the zoom it settled at: each of a zoom's frames would
    paint every node and label again at a new size), the pictures keep the graph instead. The
    board is marked as changed (`markBoard` in `lane/lane.ts`) whenever what it draws changes
    (the graph, its selected nodes and edge, a run's states and its input; not a run's mode or
    step), the graph's motion or its own element does, and is built once, as the
    glass's next frame begins, and handed to the worker with that frame (its numbers and a new
    atlas transferred, not copied): a drag changes the graph several times a frame, and the board
    was built and posted for each change (663 times in a 15-node drag of about 320 frames). The
    page's watchers (`src/liquid/observe-around.ts`) leave the graph's insides out while the lane
    draws it, so its many changes a frame are never handed to them.
    Measured (2026-12-18, production builds, Chrome, phone 390×844, 4× CPU slowdown, a node
    dragged under the bottom bar, page busy time per frame, medians of 7 interleaved rounds
    against the commit before, run twice, whose two runs differed by 3.2% at most): the SVG
    graph 9-17% less with 15 nodes (three series: 16.9%, 11.6%; two independent ones: about
    8% and 9.4%) and 16-18% less with 60 (frames over 33 ms cut by more than half); the
    Performance renderer 18-19% less with 15 and 10-12% less with 60, and the page pictured
    0 times in the drag where it was 182-198 (after a zoom, the bars are pictured once, with
    the graph left out, when the next drag starts). Zoomed in on a busy graph, node edges
    seen through the glass on the Performance renderer come out a hair softer than the
    canvas draws them (up to about 1% of glass pixels past 8 levels; accepted by the owner,
    2026-12-18). Three zooms in and out on the
    Performance renderer: 1.3% more with 15 nodes and 2.0% more with 60, the commit before
    against itself -1.7% and -0.2%, with no board sent; six Auto/Step presses: 2.5% less, no
    board sent. Menus, pan, Tidy and a run's steps (the earlier series): as before, within the noise.
  - `engine.ts`: changes an existing code path. `draw` ends by handing a packet (`packet.ts`: the
    uniforms as numbers, the scissor, which pictures are new) to a drawer (`GlassDrawer`) instead
    of calling the GPU itself: the lane's, which sends it to the worker. A frame begins only when
    the last one is drawn (`drawer.begin`), and `drawn` is called when it shows. `glassSurface`
    gives a view a stand-in for its canvas's context (the canvas itself is handed to the worker
    once). Without a lane there is no engine (`getGlassEngine` is null) and the CSS look stays.
  - `glass-layer.tsx`, `glass-lens.tsx`, `glass-popup.tsx`: one line each (two in the popup):
    the canvas's context comes from `glassSurface(canvas)` instead of `canvas.getContext('2d')`.
  - `lane/` (new): `lane.ts` (the page's side: packets and pictures out, where each handed-over
    canvas lies), `glass.worker.ts` (the worker: `gpu-backend.ts` on those canvases),
    `protocol.ts` (what they say to each other), `hold.ts` (words wait for their glass: what a
    frame writes on a host, a list, a droplet or a label goes on the page when the worker has
    drawn that frame; the kit's code is not changed for it: the elements it writes on answer
    with a stand-in for their `style` and `dataset`, and a host hands out its list and droplets
    with one too. Nothing page-wide is wrapped, and no style is worked out for it).
  - The worker tells the page whether it has WebGPU (`ready`, `failed`), and `lane.ts` passes it
    on to `src/liquid/support.ts`. A device lost mid-visit is replaced once inside the worker
    (`reset`: every glass sends all of itself again, `laneEngine` in `engine.ts`); lost again, or
    failing, WebGPU gives up (`gpu-failed`) and nothing else takes its place (the owner's decision:
    not handled): the lane ends and every glass takes its CSS look (the kit's own `lost`). When the
    kit's engine is shut down (`disposeGlassEngine`), `leaveGlassLane` gives every element its own
    `style`, `dataset`, `querySelector` and `children` back.
  - `?glassdebug` adds counters and `window.__glassLane` (`pending()`, `worker()`, `lose()`: the
    worker's device is destroyed, as a GPU may take it), `?glassdebug=stamp` a frame number on the
    page, for the tests. Read from the address the page was opened with and kept nowhere.
  - When words go on the page: when the worker answers that the frame is drawn. That answer
    comes between two showings of the page (a browser runs a frame's script and shows the page
    in one turn), so script outside the kit that reads the page on the next frame (a popup
    placed by script after its swaying anchor) reads the whole frame before any of it shows, and
    words, popup and glass mostly show together or the glass a frame first. Not always: a
    browser shows a canvas drawn in a worker when it sees fit. Measured on the frames Chrome put
    on the screen (2026-12-12, share of changing frames whose words were ahead of their glass,
    by one or two frames; the commit before the picture cache alongside): a desktop page 0 in
    every run of both; a phone-sized page 0 for a press, a pull, the lens and the notebook's tabs
    in both, 0 to 6 in 100 for the Generate and Algorithm menus in both, and for the Export menu,
    over 24 runs each, 2 to 7 in 100 (mean 5.2) in 21 runs against 4 to 7 (mean 5.4) in all 24
    before. In the other 3 runs (1 of the first 3 measured before) Chrome held the glass's frames
    back by one for the whole run: words and glass then showed on the same frame in about 85 of
    100 changing frames, where otherwise the glass shows a frame first in about 85, and words
    were ahead in 13 to 16. The frames with words ahead come in the few frames after the menu's
    new canvas joins the page, on one canvas (the bar the key is on). WebKit (read just before
    each paint, 8 runs, the commit before the picture cache in brackets): a desktop page 0 for a
    pull, but 16 in 100 for the Generate menu (20), 3 for the Algorithm menu (3.5), under 1 for
    Export (2.6), mostly the bar the key is on; a phone-sized page 1.3 to 1.6 in 100 (0.5 to
    2.7). A run of back-to-back screenshots reads higher on both (desktop 7 to 11, phone 2 to 7)
    and so did the commit before. Waiting one more frame
    of the page, or for the worker's own next frame, did not lower Chrome's figure (and the
    second halved the glass's frame rate), so neither is done. A test that steps the page's
    frames by hand pictures the page before that next frame: it must call what is not the glass's own once more after
    each step, as the browser will.
- `glass-lens.tsx`: the options the lens travels between can be named (`options`, a selector;
  default the kit's own `[role="radio"], [role="tab"]`), so a toggle group of one choice
  (`[aria-pressed]`) takes the lens too.
- `glass-card.tsx`: `GlassCardGlass`, the card's own glass (its optics, tint and shadow, exactly as
  `GlassCard` merges them) without its box, for a surface whose box is someone else's (a popover
  of the app's, beside the control that opens it).
- `glass-toast.tsx` (new here, from the kit's bd3f621): the kit's toaster, word for word, except
  that the page's lean towards an arriving toast is not brought along (`glass-gather.ts` is not
  vendored; the owner keeps the page still): `GATHER`, `canGather` and `gatherPage` stand in the
  file as the nothing they then are. Its Tailwind classes are compiled for the Liquid chunk only
  (`src/liquid/kit-utilities.css`).
  Two additions (2026-12-18, the owner's iOS look): `sideOffset`, how far from its side the
  stack sits apart from the inline edge (`offset` sets both, as in the kit), so on a phone the
  app sets the stack at the top under the Settings key or the top bar and the hint; and
  `data-glass-toast-close` on the corner close key, so a finger's tap beside it reaches it
  (`src/liquid/tap-slop.ts`).
- `glass-input.tsx` (new here, from the kit's bd3f621, unchanged): used for `GlassInputError`, the
  pill that says what is wrong with a field's value, and `INPUT_SHAKE`, the shake's numbers (the
  app's own fields carry the kit's field glass through `src/liquid/kit.tsx`, which plays the same
  shake on them). Its classes are compiled for the Liquid chunk only, as the toaster's are.
- `glass-layer.tsx`, `glass-popup.tsx` (`pageReader`'s `skip`): a glass never reads its own host
  as part of another glass's contents. Glass that lies on a frosted panel (a strip of keys on the
  Notebook) otherwise refracted its own labels, drawn with the panel behind it.
- `controls/Switch.tsx`, `controls/Checkbox.tsx`: `controlProps`, attributes for the control
  element itself (its accessible name, `id`, the app's handlers), spread after the kit's own.
- `controls/RangeSlider.tsx`: `thumbLabel`, the accessible name of the thumb's input when the
  field has no label of its own; `disabled` (no drag, no keys, faded by the kit's own 40% as its
  disabled switch and checkbox are). On a touch screen its bar takes a press in 44 px of height
  (`src/liquid/liquid.css`), but not over the words beside it (the row just before it, which
  `src/liquid/kit.tsx` marks: its label and number, a run's marks): they keep their own taps, and a
  tap on a label does nothing (owner, 2026-12-19), Chrome's moving of a finger's tap onto the bar
  nearby included. A tap the bar takes is its own: `src/liquid/tap-slop.ts` passes it to nothing.
- `controls/shared.ts` and the three controls: `onChange` also hears what caused the change
  (`ChangeCause`): UI SDK's change details when its control made it, else the kit's gesture
  (`press`, `track-press`, `drag`) and its DOM event.
- `controls/glass/runtime.ts`: a control's palette can be named around it (`data-glass-palette`),
  so it needs no `data-theme` of its own (which would bring a page theme's styles in with it). A
  view let go of while another view of the same canvas lives has that view draw again (making a
  view sizes its canvas, which wipes it).
- The canvas controls in the glass's lane (`controls/glass/`): only their drawing leaves the page,
  as the clear glass's did, and it is WebGPU's, on the worker's device. This changes existing code
  paths in `runtime.ts`.
  - `gl.ts` (new): the shader (`CONTROLS_FRAGMENT`, the kit's, unshipped: the source of
    `gpu-shader.ts`, made with naga) and the uniforms, cut out of `runtime.ts`. A view's uniforms
    go to the worker as one row of numbers (`packUniforms`). `gpu.ts` (new): the drawing on
    WebGPU, straight onto the control's canvas (the kit drew every control on one WebGL canvas
    and copied it over).
  - `runtime.ts` keeps the kit's motion and reads: each control's `step`, its lens, the cursor
    light and the press light, the theme and surface reads, the loop that sleeps at rest. Where
    the glass has a lane it sends each frame to the worker as those numbers and a tape of what
    the control painted on its two layers (`tape.ts`, new: the control's own `draw` runs against
    a stand-in context that writes its Canvas2D calls down; a layer taped as it was last painted
    is not sent again). `lane-worker.ts` (new, run by `lane/glass.worker.ts`) plays the tapes on
    its own layers, uploads them and draws with `gpu.ts` onto the control's canvas. So the page
    holds no GPU context for the controls, and paints and uploads nothing for them. A device
    replaced mid-visit draws them again from the worker's own layers. Without a lane there is no
    view (as the kit had none without WebGL2).
  - The worker's canvas is one `runtime.ts` makes itself, laid directly after the control's own
    canvas with the same class and style (read again when the control re-renders) and handed
    over; the control's own canvas stays empty in the lane. So an effect mounted twice hands
    over two canvases in turn, never one twice; a worker that can no longer draw (the lane's
    worker gone: `LaneGuest.gone`, `controls-lost`) is not replaced, and its canvases keep their
    last picture.
  - Words wait for their glass here too: the one thing a control's frame writes on the page
    (the worker's canvas's box, when the control's own was moved or resized) goes on the page
    when the worker answers that frame. The worker answers from a later task than the one it
    drew in, so the picture reaches the page before the answer or with it (nothing on the page
    moves with a control's glass, so its glass may show a frame early, unlike the clear
    glass's). Measured on displayed frames (2026-12-12; a switch toggled 10 times, a slider
    dragged 2 s): 0 changing frames in which the page was ahead of a control's glass, in Chrome
    (screencast, phone-sized and desktop, also at 4x CPU) and WebKit (read before each paint,
    and back-to-back screenshots). What is not held: the control's glass itself shows one frame
    (1/60 s) after the frame that worked it out, where the page drew it in that same frame, and
    the app's own words beside a control (a slider's number) are not the kit's to hold.
  - A worker that is eight frames behind is sent no more until it answers (`BEHIND`); the
    controls' motion goes on, and they are drawn as they then stand.
  - `stop` (through `onLeaveGlass` in `lane/lane.ts`, when the kit's engine is shut down): the
    runtime's listeners (one abort signal; `capture: true` where they took `true`), its
    watchers and its frame are taken away, where the kit kept them for the life of the page. The
    next control starts it again.
  - `lane/lane.ts`: `join` (another drawing in the lane's worker: it hears the worker's messages
    that are not the engine's, and when the worker is gone) and `onLeaveGlass`; `lane/protocol.ts`
    and `lane/glass.worker.ts` pass the controls' messages on. `?glassdebug=stamp` also numbers
    the controls' frames (a second square on the page).
- `controls/glass/useGlassCanvas.ts`: no view is made for a canvas whose effect was already
  cleaned up (an effect mounted twice): that view would wipe what the live one drew, and the
  control stayed blank until the pointer passed over it.
- Glass that lies on moving glass rides with it (the keys on a sheet being dragged, a panel's keys
  while it opens). The kit took such glass a new picture on every frame of the move.
  - `engine.ts`: each glass `glassIn` reports says whether the glass that asked lies on it (`under`).
  - `glass-layer.tsx` (`pageReader`): the copy it keeps is placed by where the glass is in the
    window, not in the picture. While glass under this one has just moved or changed size
    (all of it by the same amount, within `RIDE_SETTLE`), the copy is kept and read from where the
    glass was when it was made (`ride`): the glass shows what it showed, and goes with its
    carrier, as a sticker on a tray does. Once the carrier has rested for `RIDE_SETTLE` the glass
    is pictured again, once. A box that scrolls inside glass tells the readers on it
    (`scrolled`), which picture again on the next frame they do not ride.
  - `dom-snapshot.ts`: `solid` paints the root at full strength whatever its own opacity; the
    carrier under a riding glass is drawn so (its fade is the carrier's own, not the picture's).
  - Measured (2026-12-12, phone sheet dragged 2 s, WebKit iPhone profile, three runs): the page
    pictured 1 time a drag where it was 62 to 66, the page's work per frame 0.65 ms where it
    was 1.6; the keys within 1 px of the sheet on every frame, and the same picture as a fresh
    one once settled (0.000% of pixels differ).
- `glass-layer.tsx` (`pageReader`, `same`): other glass in a glass's picture that stands where it
  stood, its body `WITH_GLASS_APART` or more from this glass's body, no longer makes this glass
  copy its picture again when it is only drawn differently (all it adds there is the far edge of
  its soft shadow; the same reasoning as `mix:apart`). Keys on a panel copied on every frame that
  a bar across the page drew a new light. Measured (2026-12-13, WebKit desktop, Auto/Step x10
  with the edge list open): 0 copies where the whole-app pass made 63 to 71 (base 35).
- Leftovers after a menu closes (fixes, 2026-12-19):
  - `glass-layer.tsx` (`pageReader`): the glass looks again once all glass is still (`recheck`,
    at the end of the engine's first frame with nothing on its way: `GlassEngine.still`, new in
    `engine.ts`) whenever its copy may hold other glass that was still on its way: a copy made with
    other glass in it, one kept by that rule although the other glass was drawn again (it stands
    apart, but what the copy drew of it, a toolbar's keys swaying as a menu closes into it, may
    have moved), one kept as made less than `WITH_GLASS_EVERY` ago, and a read past a moving board
    (`mix:apart`; then once the board has been still for `WITH_GLASS_EVERY` too). At that look the
    copy is made again only if the other glass was drawn again or moved since; else nothing more
    happens (no frame). And `hostChanged` (called by `glass-popup.tsx` when a surface leaves the
    page, and by both when a glass is first drawn, its plain look going): clear glass whose copy
    drew that host copies again at that look (`lost`). Before, the zoom and edit bars above a
    phone's toolbar kept a dark band of the menu or the toolbar's keys mid-motion along their lower
    edge, the Notebook's step bar a piece of the Copy link pop-up, and, after a glass that came
    late, the plain look's rim of the toolbar, until something else drew them. (A look every
    `WITH_GLASS_EVERY` while the other glass moved, tried first, copied again on every look: a
    phone's menu cost a dozen copies more as it closed.)
  - `engine.ts` (`drawnFirst`, called with `hostChanged` when a glass first draws): a rim whose
    picture of its surroundings was taken while glass near it still wore its CSS look, with the page
    in view (a glass that came after the curtain lifted), takes that picture again. The rims of the
    zoom and edit bars kept the light of the toolbar's plain look along their lower edge until
    something else made them picture their surroundings.
    Not fixed: two glasses near each other each draw the other in their copy, and a frame that
    only reads a new picture tells no one (so that they do not copy each other for ever); after a
    phone is turned, or Liquid comes back, the seam between the zoom bar and the toolbar can rest
    a few levels off what a full redraw draws (a faint band, at most 14 levels; the same before).
  - `engine.ts` (`Pulled.on`): the host a pull's translate and scale were written on, to take
    them back from when the glass goes: its canvas has left the host by then, and a swell not yet
    at rest stayed on the control in every theme (the Settings key a hair larger) until pressed.
  - `glass-popup.tsx` (`setTrigger`): a popup that takes a canvas another popup wrote on (a
    toolbar's glass, handed from one key's popup to another's) writes all of its own on it again:
    a scale the other left there (the toolbar swollen under the pointer) was kept, and the toolbar's
    glass stood about 1.7% smaller than its keys until the pointer came back.
- **No glow (the owner's decision, 2026-12-13; not the kit's look).** `engine.ts`: `GLOW_ON` (new,
  `false`) turns off the flash of a pressed button, of a choice made in a surface and of a lens that
  lands (`flash`), and `glass-popup.tsx` the light that rises on a control as its menu opens or is
  pressed (`light`). Nothing is worked out, drawn or kept awake for them. Untouched: the glass, its
  refraction, rim and the reflection between neighbours, the hover swell, the pull with its stretch
  and spring, the lens's slide and menus growing out. `true` gives the kit's behaviour.
- **The light under a press, on the bars only (the owner's decisions, 2026-12-18 and 2026-12-20,
  measured first).** `engine.ts`: `LIGHT.on` is `true` again (it was `false` from 2026-12-13), the
  kit's soft white light where a press lands, as iOS glass lights up under a finger. Departures from
  the kit, each for the cost or the look:
  - The light is the bars' (a toolbar, a strip of keys, a pill button): a press that lands in a
    surface that holds content lights nothing (`UNLIT`: a menu or popup, a card, a panel or sheet
    such as the Notebook, a field, a notification; their words fell under 4.5:1 under it), nor a
    press on a bar while a menu out of it is open (`GlassView.lightless`, set by `glass-popup.tsx`'s
    control: that press only closes the menu, and lighting it drew frames the bar does not draw for
    it). The canvas controls (`controls/glass/runtime.ts`, all in menus and panels) keep the light
    off (`LIGHT.on` is `false` there). No key lights glass (`LIGHT.keys`; the kit: Space or Enter
    on the focused control).
  - The shape growing out of a bar into its menu does not take the bar's light (`glass-popup.tsx`,
    `lightOf`): the light fades on the bar alone. Glass that takes the place of lit glass on the same
    host (a bar's glass handed to its menu's anchor as the first menu opens) takes its light over
    (`leftLights`), so it fades there too instead of going out at full strength.
  - Only the innermost glass the press lands on is lit, and only when the press lands (`beam.pending`):
    not glass the held pointer comes onto later, and none of it runs on into glass melted into the
    pressed one (its `uNearLight` is always out). Neighbouring bars are not drawn for it.
  - The kit found the lit glass by drawing every glass on the page on each press and each move of a
    held pointer (`pointer.moved`), the board's drags included. Now a press that lands on no glass
    counts for nothing, only the glass it may light (`lightDue`) is drawn for it, and a held pointer's
    moves are not listened to.
  - The light stays where the press landed, as the kit's does (owner, 2026-12-20: a light that
    followed the finger made a bar draw on every frame of a slide along it, about 60% more often).
  - A fading light is out once what is left of it is under half a level of white (`LIGHT.rest`):
    the kit's spring went on drawing an invisible tail for a few more frames.
  - A canvas whose glass left it while lit is left out of every picture of the page until a frame
    drawn after that is on screen (`leftLit`, `hideFromPictures` in `dom-snapshot.ts`): a bar that
    pictured its surroundings then mirrored the light, and a menu kept that bar so in its own picture.
  - Off with Increase Contrast or Reduce Transparency (`pressLightOff`).
  How strong and how big: `LIGHT.strengthDark` (Liquid's dark page; `strength` for a light one) and
  `LIGHT.size`, `sizeMin`, `sizeMax` (its radius from the glass's longer side), in `engine.ts`.
- **The device's display settings (the owner's decision, 2026-12-18; not in the kit).**
  `engine.ts`: `ACCESS_GLASS`, `accessible`: with "Increase contrast" (`prefers-contrast: more`)
  every glass's tint cover rises to 0.88 and its rim becomes a white line (alpha 0.75, 1.5 px);
  with "Reduce transparency" (`prefers-reduced-transparency: reduce`) the cover is whole, so no
  board detail shows through. With neither, the lens model is passed on untouched (the same
  object), so the glass is as before to the pixel. A change of either setting redraws every glass
  once (`invalidateAll`); nothing is listened to per frame. The colours of the words on the glass
  and the veils painted before the glass draws come from `tokens.css` under the same two media
  queries. Measured (2026-12-18, Chrome, phone, Liquid): words on glass at least 8.35:1 with
  increased contrast over a busy board, bars and open menus (6.66:1 at the lowest without it);
  under reduced transparency no glass pixel changes between two different boards.
- **No light following the mouse (the owner's decision, 2026-12-13; not the kit's look).**
  `engine.ts`: `CURSOR_LIGHT_ON` (new, `false`) turns off the rim light that leans towards a mouse
  pointer on glass that says `cursorLight` (every bar, key, lens and canvas control): the rim keeps
  its fixed light, as on a touch screen and before a mouse first moves. The engine and the canvas
  controls' engine (`controls/glass/runtime.ts`, the same switch) no longer follow the pointer:
  their `pointermove`, `pointerleave` and (the controls') `scroll` listeners return at once, so a
  mouse moving over still glass asks for no frame and no draw. Measured (2026-12-13, desktop,
  mouse moved 2 s beside a still bar, to the worker): 0 messages where it was 79 to 167, Chrome
  and WebKit. `true` gives the kit's behaviour back.
- `lane/lane.ts`: `glassLaneAble` says whether the lane's worker has said it can draw or has drawn
  a frame. The page's wait for its glass asks it (`src/liquid/ready.ts`): a slow phone whose
  glass is on its way is waited for, where one whose glass cannot draw is not.

- A glass inside another glass's host (a field or a lens in a menu out of a toolbar; fixes, 2026-12-13):
  - `glass-popup.tsx`: the anchor's `ready` goes back to false when the anchor leaves its control.
    A toolbar's glass is handed from one key's popup to another's and back (`Body` in
    `src/liquid/kit.tsx`); the second time a popup took it, the toolbar was never marked
    `data-glass-ready` again and kept its CSS look (a white veil) under its glass.
  - `engine.ts`, `surfaceColorOf`: a glass host that has yet to draw is not a painted surface
    (its CSS look stands in for its glass and goes once it has drawn), so glass inside it takes
    the tone it will have then. Read on the veil, a field and a lens on a dark page turned to
    light glass (a pale white pill) and stayed so. Changes an existing code path.

- A popup that changes size while open (Generate's Weighted row, its tabs, the edge pop-up's
  buttons; fix, 2026-12-16):
  - `lane/size-hold.ts` (new): when a press or a key goes down in an open popup, where everything
    in it lies is read; when the popup then changes size while at rest, the page shows it as it was
    (what stayed put back by a transform, what came hidden, what went shown again out of the flow,
    its canvas and shadow where they were) until its glass of the new size is drawn, then all of it
    goes in one frame (put back by as much if the popup is then put a hair elsewhere, as its menu is put on
    a whole pixel; moves are by whole device pixels, so what is held is drawn exactly as it was). Its surface is cut (`--glass-cut`, its `clip-path`) to the size the page
    shows while a drawing of the other size may reach the screen a frame early or late (an old,
    bigger glass cut to a new, smaller size gets its rim drawn on the cut edge, `--glass-cut-rim`,
    the surface's `::after`). From the
    change until the new glass shows, a press in the popup is meant for what the screen shows: if
    the page has something else there, it goes nowhere, and a tap acts on the control the screen
    showed.
  - `lane/lane.ts` (`holdGlassFrame`): that frame of every glass is drawn ahead; once the worker
    has drawn it, the page's next frame shows the change and the drawing goes on the canvases
    (growing: from that frame's script; shrinking: on the page's next frame, so never before the
    page's own). `lane/glass.worker.ts`, `gpu-backend.ts`: such a frame is
    drawn into a picture off the screen (`hold`) and copied onto its canvas on `present`; a canvas
    that has yet to show anything is drawn at once (it has no box on the page until then).
  - A popup's canvas is pinned to its bottom edge when it opened upward (`fromBottom`), and leaves
    120 CSS px of room to grow (`room`, about 1 MB while a popup is open), so that growing takes no
    new canvas (the page learns a canvas's new size a frame after the worker shows it).
    `src/components/ui-sdk/popover.tsx`: a popup that opened upward keeps its bottom edge from the
    moment its content changes, before the glass measures it.

- When a popup's glass stops drawing (2026-12-18; the jolt 2026-12-19): `glass-popup.tsx` (`rests`,
  `REST_PX`, `JOLT_REST_PX`, `swayLeft`). The glass draws on every frame while a spring of it moves,
  and stops when every spring is at rest: the kit's own rest (`stepSpring`) is when a spring is
  within a two-thousandth of a unit of its target. The control's swell (hover, press, and the swell
  that greets the surface back) bounces on such springs, and its last half second moved the glass
  by less than a hundredth of a pixel, every frame of it drawn. Each swell spring is now at rest as
  soon as all that is left of its swing (bounded from where it is and how fast it goes) would move
  the glass by less than a tenth of a screen pixel; it is then put at its target, as the kit's own
  rest does, and the frame after it (the rims' pictures of their surroundings, taken once all is
  still) comes that much sooner.
  The neck's jolt (`recoil`, menus that stretch out of the bar) squeezes the bar and its keys by up
  to about a pixel and eases them back over seconds. Owner decision (2026-12-19): it stops once
  what is left is under a quarter of a screen pixel, for the glass (its corners, which move the
  most) and for the keys alike: the keys' sway is written in steps (SWAY_STEP), so the jolt also
  waits until what was last written on them is that close to rest (`swayLeft`). Glass and keys then
  land together on exactly the resting positions they had before, by a last hop of under a quarter
  of a screen pixel. Nothing else is changed: the motion is the same until then, and the glass at
  rest is the same.
  Measured (production builds, Chrome with WebGPU, last glass drawing after the press that opens or
  shuts, desktop 1440×900 / phone 390×844 at 4× CPU slowdown): shutting Generate, Algorithm, Export
  or Settings 1.05–1.14 s / 1.32–1.38 s before, 0.65–0.75 s / 0.98–0.99 s now; opening Settings
  with the pointer left on its key 0.96 s before, 0.64 s now; opening Generate, Algorithm or Export
  2.41 s / 2.46–2.48 s before, 1.86–1.89 s / 2.1–2.25 s now (last hop: the bar's ends 0.20 / 0.15
  screen pixel, labels about 0.11). Menus at rest are pixel for pixel as before.

- Lighter presses (2026-12-16):
  - `engine.ts`, `GlassView.steady` (new): a view whose painter paints what lies in its own
    canvas's space, not the page behind its glass, has its layers painted when it says so
    (`repaint`, `dirty`), when its canvas changes size and as they age (`REPAINT_EVERY`), not on
    every frame it moves. Changes an existing code path (`frame`, `draw`).
  - `glass-lens.tsx`: the lens is such a view. What it paints of the options is measured from the
    page (`measureOptions`, in the container's own px) as the lens shows, and again on its next
    frame that moves after an option changed on the page (a label, its colour, the selection, a
    tooltip, its own marks such as `data-glass-traveling` once they are on the page: a mutation
    observer, which leaves out the container's own style, the canvas, and a mark written again as
    it was or changed back within one batch, such as a roving `tabindex`) or the pointer came onto
    or left an option (`:hover`), and as its layers age: where the kit read the page again. From
    those marks it paints the picture the kit painted (`paintOptions`): the kit read the options on
    screen, so while the container is scaled (its bar swelling under a press, a pull) its boxes,
    icons and where each label sits grow with the scale and the canvas, inside the container,
    shows them scaled once more (the labels' type stays the page's size). On a frame the lens
    moves with nothing changed but the container's scale on screen (from the engine's
    measurement, `lastRectOf`), it is painted from the same marks, nothing of the page read; with
    nothing changed at all, not at all. A painting that says the same as the last one, to a
    hundredth of a px, is not handed to the worker again (as the swell comes to rest, the scale
    still changes by a ten-thousandth). A press held on Auto or Step (Chrome, 10 presses each): a
    phone paints 30 times where the kit painted 44, and hands the worker the same pictures, press
    for press (47 to 61); a desktop, where the mouse over the option brings its tooltip (placed by
    script on every frame, so measured again on every frame the lens moves, as the kit read it),
    paints 37 or 38 times where the kit painted 43 or 44, and hands 64 to 68 pictures where it
    handed 66 to 70.
  - Nothing of the page's layout is read in a press: the pull (`engine.ts`) reads the host's own
    translate, where the glass rests and its size on its first frame, from that frame's measurement
    (`snap`), before anything of the pull is written; the lens (`glass-lens.tsx`) keeps the
    orientation it last worked out (each resize and change of the container's orientation; read
    again on the press only when the container names it) and takes where the press landed in the
    container from where the engine last measured the container (`lastRectOf`, new: the box at the
    start of the last frame it drew; every visible glass is measured on every frame, so it is where
    the page last showed it), or, never measured, reads it when it is first needed (glass appearing
    under a held press, the first move). A move still measures the pointer in the container, as
    the kit did, so the bar swelling under a still finger counts as moving it. A read in the press made
    the browser work out the styles and layout of the whole page before the press could go on.
  - `src/liquid/liquid.css`: a body of glass gives its plate's texture and marks
    (`.gs-panel::before`, `::after`, which draw nothing there) corners of their own instead of
    `inherit`. A pseudo-element that inherits a value from the body made every child of the body
    be restyled each time the glass wrote the body's `scale` or `translate` (every frame of a press
    or a pull): 4 elements are restyled where 20 were.

Lint relaxes two style rules here only (`eslint.config.js`). Only `src/liquid/` imports this folder,
as its own lazy chunk with its own stylesheet (the glass lab and the Liquid theme).

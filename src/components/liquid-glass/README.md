# Liquid Glass (vendored)

From [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) at commit `bd3f621`,
MIT (see `LICENSE` in this folder). Only the parts Graphisual uses: the engine and its page
snapshot, the glass layer, button, button group, lens and tabs, popup, menu, dropdown menu,
popover, select, card (the menu's surface) and the canvas controls (switch, checkbox, range slider)
with their own glass runtime. Every file's header and its credits to the projects it ports from
are kept.

Changes from upstream (each forked file says so in its header, under the MIT line; the optics,
springs, light and cohesion constants are untouched):

- `dom-snapshot.ts`: an element can be painted by its owner instead (`setElementPainter`). Our
  graph's SVG is drawn by our own renderer as it is on screen, not as an image cached by its size.
- `glass-layer.tsx`:
  - Clear glass can be told that what lies behind it changed (`backdropChanged`), so it takes a new
    picture on its next frame instead of polling (`live`). What its rim mirrors of its
    surroundings is not taken again for it: only when the unmodified kit would (on mount, a new
    size, a re-read of sizes and colours), as the kit does without `live`.
  - Clear glass can read one picture of the page kept for all of it (`setPagePicture`, kept by
    `src/liquid/page-picture.ts`) instead of taking its own on every frame it moves. Other glass in
    its picture that it has not melted into is drawn on a copy of that picture, as its own picture
    held it (`withGlass`). `forgetPicture` lets go of a picture the owner no longer uses.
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
    WebGL context. The next glass makes a new engine.
  - Changes an existing code path (`under`): a press inside a popup's surface written inside a
    glass's host (`data-glass-popup`, `data-glass-card`: a menu opened from a key of a bar) is not
    a press on that glass, as the kit's own popup, which lies outside its group, never is
    (`pressIn`): the pointer light, a button's flash and the pull ask it instead of `contains`.
- `glass-popup.tsx`: the same for the popup's anchor (`pressIn`): a press in a surface written
  inside the anchor does not press it, and the pointer on that surface has left it.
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
  This changes existing code paths: those springs are read through `paced`/`pace` (in
  `glass-layer.tsx`, `glass-lens.tsx`, `glass-popup.tsx`, the canvas controls and their
  `runtime.ts`), and `glass-popup.tsx` is forked.
- `glass-lens.tsx`: the options the lens travels between can be named (`options`, a selector;
  default the kit's own `[role="radio"], [role="tab"]`), so a toggle group of one choice
  (`[aria-pressed]`) takes the lens too.
- `glass-card.tsx`: `GlassCardGlass`, the card's own glass (its optics, tint and shadow, exactly as
  `GlassCard` merges them) without its box, for a surface whose box is someone else's (a popover
  of the app's, beside the control that opens it).
- `controls/Switch.tsx`, `controls/Checkbox.tsx`: `controlProps`, attributes for the control
  element itself (its accessible name, `id`, the app's handlers), spread after the kit's own.
- `controls/RangeSlider.tsx`: `thumbLabel`, the accessible name of the thumb's input when the
  field has no label of its own; `disabled` (no drag, no keys, faded by the kit's own 40% as its
  disabled switch and checkbox are).
- `controls/shared.ts` and the three controls: `onChange` also hears what caused the change
  (`ChangeCause`): UI SDK's change details when its control made it, else the kit's gesture
  (`press`, `track-press`, `drag`) and its DOM event.
- `controls/glass/runtime.ts`: a control's palette can be named around it (`data-glass-palette`),
  so it needs no `data-theme` of its own (which would bring a page theme's styles in with it). A
  view let go of while another view of the same canvas lives has that view draw again (making a
  view sizes its canvas, which wipes it).
- `controls/glass/useGlassCanvas.ts`: no view is made for a canvas whose effect was already
  cleaned up (an effect mounted twice): that view would wipe what the live one drew, and the
  control stayed blank until the pointer passed over it.

Lint relaxes two style rules here only (`eslint.config.js`). Only `src/liquid/` imports this folder,
as its own lazy chunk with its own stylesheet (the glass lab and the Liquid theme).

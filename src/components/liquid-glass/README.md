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

Lint relaxes two style rules here only (`eslint.config.js`). Only `src/liquid/` imports this folder,
as its own lazy chunk with its own stylesheet (the glass lab and the Liquid theme).

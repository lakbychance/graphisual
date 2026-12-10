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
- `glass-layer.tsx`: clear glass can be told that what lies behind it changed (`backdropChanged`),
  so it takes a new picture on its next frame instead of polling (`live`).

Lint relaxes two style rules here only (`eslint.config.js`). Only `src/liquid/` imports this folder,
as its own lazy chunk with its own stylesheet (the glass lab now, the Liquid theme later).

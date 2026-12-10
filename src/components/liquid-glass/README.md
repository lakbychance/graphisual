# Liquid Glass (vendored)

From [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) at commit `bd3f621`,
MIT (see `LICENSE` in this folder). Only the parts Graphisual uses: the engine and its page
snapshot, the glass layer, button, button group, lens and tabs, popup, menu, dropdown menu,
popover, select, card (the menu's surface) and the canvas controls (switch, checkbox, range slider)
with their own glass runtime. Every file's header and its credits to the projects it ports from
are kept.

Changes from upstream: none yet (imports already relative). Lint relaxes two style rules here only
(`eslint.config.js`). Nothing in the app imports this folder; it is meant to load as its own lazy
chunk, only when the Liquid theme is used.

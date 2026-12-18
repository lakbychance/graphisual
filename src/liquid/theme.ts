/**
 * The Liquid theme's needs, as the theme engine asks for them (`theme/needs.ts`; registered in
 * `src/themes.ts`, only in builds that have the theme):
 * - its device check: Liquid draws only with WebGPU (`support.ts`);
 * - its part: the glass chunk (`index.tsx`), which fills the controls' socket with the Liquid Glass
 *   kit's parts and brings its own notifications;
 * - how the page opens with it saved, how it is entered and left: never seen without its glass, behind
 *   the curtain or the picture of the theme the page had (`entry.ts`).
 */
import type { ThemeNeeds } from "@/theme/needs";
import { enterLiquid, liquidPart, openOnLiquid, themeChanged } from "./entry";
import { liquidShowable, liquidSupported, watchLiquidSupport } from "./support";

export const liquidNeeds: ThemeNeeds = {
  support: { known: liquidSupported, showable: liquidShowable, watch: watchLiquidSupport },
  part: liquidPart,
  open: openOnLiquid,
  enter: enterLiquid,
  leave: themeChanged,
};

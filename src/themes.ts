/**
 * The theme list: the themes Settings offers, in its order, and the needs any of them declares
 * beyond its tokens (see `theme/needs.ts` and the theme README). The one place that says which
 * themes with needs a build has: the build flag below keeps Liquid, and every line of its code, out
 * of production builds (see vite.config.ts), where a saved Liquid opens as Tungsten.
 */
import { Bolt, Droplet, Monitor, Ruler, StickyNote } from "lucide-react";
import { THEME } from "@/theme/constants";
import { declareThemes } from "@/theme/needs";
import { liquidNeeds } from "@/liquid/theme";

declareThemes([
  { value: THEME.LIGHT, label: "Paper", icon: StickyNote },
  { value: THEME.DARK, label: "Tungsten", icon: Bolt },
  { value: THEME.BLUEPRINT, label: "Blueprint", icon: Ruler },
  __LIQUID_THEME__ ? { value: THEME.LIQUID, label: "Liquid", icon: Droplet, ...liquidNeeds } : { value: THEME.LIQUID, leftOut: THEME.DARK },
  { value: THEME.SYSTEM, label: "System", icon: Monitor },
]);

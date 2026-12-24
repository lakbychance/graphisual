/**
 * The theme list: the themes Settings offers, in its order, and the needs any of them declares
 * beyond its tokens (see `theme/needs.ts` and the theme README). The one place that registers the
 * themes with needs: Liquid, whose code is downloaded only when it is chosen or saved.
 */
import { Bolt, Droplet, Monitor, Ruler, StickyNote } from "lucide-react";
import { THEME } from "@/theme/constants";
import { declareThemes } from "@/theme/needs";
import { liquidNeeds } from "@/liquid/theme";

declareThemes([
  { value: THEME.LIGHT, label: "Paper", icon: StickyNote },
  { value: THEME.DARK, label: "Tungsten", icon: Bolt },
  { value: THEME.BLUEPRINT, label: "Blueprint", icon: Ruler },
  { value: THEME.LIQUID, label: "Liquid", icon: Droplet, ...liquidNeeds },
  { value: THEME.SYSTEM, label: "System", icon: Monitor },
]);

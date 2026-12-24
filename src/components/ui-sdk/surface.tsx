import { use, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GlassContext, type GlassFrostKind, type GlassSheetMotion } from "./glass";

/**
 * Frosted glass for a surface that holds content, while the glass is on (`GlassContext`): the
 * kit's card glass (`card`: a panel, a sheet, a label, a pill) or its field glass (`field`: a text
 * box, a number box). Returns `[host, glass]`: spread `host` on the element that is the surface
 * (positioned, not scrolling, with the corners the glass takes) and render `glass` as its first
 * child. The surface's own plate steps aside through tokens (`data-glass-frost`, in the glass's
 * own stylesheet). Without the glass: no attributes and nothing to render.
 */
export function useFrost(kind: GlassFrostKind = "card"): [host: { "data-glass-host"?: ""; "data-glass-frost"?: GlassFrostKind }, glass: ReactNode] {
  const glass = use(GlassContext);
  if (!glass) return [{}, null];
  return [{ "data-glass-host": "", "data-glass-frost": kind }, <glass.Frost kind={kind} />];
}

/** Whether the glass is on (`GlassContext`): for what lays itself out differently in it. */
export function useGlassOn(): boolean {
  return use(GlassContext) !== null;
}

/**
 * How a sheet of glass moves between its two ends while the glass is on (`GlassKit.sheet`), or null:
 * the sheet keeps its theme's own motion.
 */
export function useSheetMotion(): GlassSheetMotion | null {
  return use(GlassContext)?.sheet ?? null;
}

/** Panel — raised surface with the skin's texture overlay (grain, scanlines, hatch…). */
export function Panel({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("gs-panel", className)} {...props} />;
}

/** Well — sunken region (where toggles, tabs and inputs sit). */
export function Well({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("gs-well", className)} {...props} />;
}

/** Kbd — key cap used in shortcut lists and menu shortcuts. */
export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return <kbd className={cn("gs-kbd", className)} {...props} />;
}

/** Label — small muted caption; skins decide its case, tracking and face. */
export function Label({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("gs-label", className)} {...props} />;
}

/** Divider — hairline between control groups. */
export function Divider({ className, orientation = "vertical", ...props }: ComponentProps<"span"> & { orientation?: "vertical" | "horizontal" }) {
  return <span role="separator" aria-orientation={orientation} data-orientation={orientation} className={cn("gs-divider", className)} {...props} />;
}

export interface CardButtonProps extends ComponentProps<"button"> {
  selected?: boolean;
  icon?: ReactNode;
  title: string;
  subtitle?: string;
}

/** CardButton — selectable tile (algorithm / template cards). */
export function CardButton({ selected, icon, title, subtitle, className, ...props }: CardButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-selected={selected || undefined}
      className={cn("gs-card-button", className)}
      {...props}
    >
      {icon && <span className="gs-card-icon" aria-hidden="true">{icon}</span>}
      <span className="gs-card-title">{title}</span>
      {subtitle && <span className="gs-card-subtitle">{subtitle}</span>}
    </button>
  );
}

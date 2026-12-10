import { createContext, type ComponentType } from "react";

/**
 * The glass path of the ui-sdk wrappers. Off by default (null): every control renders exactly as
 * its theme draws it. `<LiquidGlass>` (`src/liquid/`, its own lazily loaded chunk with the Liquid
 * Glass kit) switches it on: a toolbar is then one body of the kit's glass, and its own plate and
 * keys step aside through tokens (`[data-glass-body]` in `src/liquid/liquid.css`).
 */
export interface GlassKit {
  /** The kit's glass layer for a body of glass, rendered as the body's first child. */
  Layer: ComponentType;
}

export const GlassContext = createContext<GlassKit | null>(null);

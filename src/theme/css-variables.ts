/**
 * CSS Variable Utility with Caching
 *
 * Provides cached access to CSS variables for better performance,
 * and typed accessors for common node/edge color states.
 */

// Cached CSS variable reader
const cache: Map<string, string> = new Map();

/**
 * Get a CSS variable value with caching.
 * Call invalidateCSSVarCache() when theme changes.
 */
export function getCSSVar(name: string): string {
  if (!cache.has(name)) {
    cache.set(name, getComputedStyle(document.documentElement).getPropertyValue(name).trim());
  }
  return cache.get(name)!;
}

/**
 * Clear the CSS variable cache. Should be called when theme changes.
 * Whoever drew with what was read (the Performance renderer's canvas) hears of it (`watchCSSVars`).
 */
export function invalidateCSSVarCache(): void {
  // Nothing read since the last clear: nothing drawn holds old colours.
  if (cache.size === 0) return;
  cache.clear();
  generation++;
  for (const listener of listeners) listener();
}
let generation = 0;
const listeners = new Set<() => void>();
/** How many times the cache was cleared: what was read before the last clear may be another theme's. */
export const cssVarGeneration = () => generation;
/**
 * Hear each clear (for `useSyncExternalStore`, with `cssVarGeneration`). The page's colours change
 * (`data-theme`) just before: a renderer keyed on this draws again in them within the same frame,
 * whatever changed them (a theme picked, the device's light or dark under "system", a saved theme
 * with needs shown once this visit knows it can be), where one keyed on the saved theme missed the last two.
 */
export function watchCSSVars(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// ============================================================================
// Typed Color State Accessors
// ============================================================================

export type NodeColorState = 'default' | 'visited' | 'path' | 'cycle' | 'start' | 'end';
export type EdgeColorState = 'default' | 'traversal' | 'path' | 'cycle';

export interface GradientColors {
  start: string;
  mid: string;
  end: string;
}

/**
 * Get gradient colors for a node based on its visualization state.
 */
export function getNodeGradientColors(state: NodeColorState): GradientColors {
  switch (state) {
    case 'start':
      return {
        start: getCSSVar('--gradient-start-start'),
        mid: getCSSVar('--gradient-start-mid'),
        end: getCSSVar('--gradient-start-end'),
      };
    case 'end':
      return {
        start: getCSSVar('--gradient-end-start'),
        mid: getCSSVar('--gradient-end-mid'),
        end: getCSSVar('--gradient-end-end'),
      };
    case 'path':
      return {
        start: getCSSVar('--gradient-path-start'),
        mid: getCSSVar('--gradient-path-mid'),
        end: getCSSVar('--gradient-path-end'),
      };
    case 'cycle':
      return {
        start: getCSSVar('--gradient-cycle-start'),
        mid: getCSSVar('--gradient-cycle-mid'),
        end: getCSSVar('--gradient-cycle-end'),
      };
    case 'visited':
      return {
        start: getCSSVar('--gradient-visited-start'),
        mid: getCSSVar('--gradient-visited-mid'),
        end: getCSSVar('--gradient-visited-end'),
      };
    case 'default':
    default:
      return {
        start: getCSSVar('--gradient-default-start'),
        mid: getCSSVar('--gradient-default-mid'),
        end: getCSSVar('--gradient-default-end'),
      };
  }
}

/**
 * Get the edge color based on visualization state.
 * Note: Uses node-stroke for default rather than edge-default, which is an rgba.
 */
export function getEdgeColor(state: EdgeColorState): string {
  switch (state) {
    case 'path':
      return getCSSVar('--color-edge-path');
    case 'cycle':
      return getCSSVar('--color-edge-cycle');
    case 'traversal':
      return getCSSVar('--color-edge-traversal');
    case 'default':
    default:
      return getCSSVar('--color-node-stroke');
  }
}

// ============================================================================
// Theme Snapshot (for export inlining)
// ============================================================================

/**
 * Collect all CSS custom-property names declared anywhere in the app's
 * stylesheets — both the base `:root` block and every `[data-theme="..."]`
 * override block. Auto-discovering (no hand-maintained registry), so newly
 * added tokens are picked up automatically.
 */
function collectDeclaredTokenNames(): Set<string> {
  const names = new Set<string>();

  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // Cross-origin stylesheets throw on access - skip them.
      continue;
    }

    for (const rule of rules) {
      if (!(rule instanceof CSSStyleRule)) continue;
      // Tokens live in `:root` and `[data-theme="..."]` blocks. Walking both
      // means override-only tokens are captured too, not just `:root` defaults.
      // Blocks may be grouped with playground skin scopes (`:root, [data-skin="paper"]`).
      const isTokenBlock = rule.selectorText
        .split(',')
        .some((s) => s.trim() === ':root' || s.trim().startsWith('[data-theme'));
      if (isTokenBlock) {
        for (const prop of rule.style) {
          if (prop.startsWith('--')) names.add(prop);
        }
      }
    }
  }

  return names;
}

/**
 * Resolve every declared theme token to its computed literal value for the
 * currently active theme. This is the single source of truth for export
 * inlining (SVG/PNG), where `var(--token)` references must become concrete
 * hex/rgba values. Uncached - export is infrequent and needs live values.
 */
export function getThemeSnapshot(): Record<string, string> {
  const styles = getComputedStyle(document.documentElement);
  const snapshot: Record<string, string> = {};

  for (const name of collectDeclaredTokenNames()) {
    const value = styles.getPropertyValue(name).trim();
    if (value) snapshot[name] = value;
  }

  return snapshot;
}

/**
 * Get node stroke color based on visualization state.
 * Matches 2D node stroke behavior.
 */
export function getNodeStrokeColor(state: NodeColorState): string {
  switch (state) {
    case 'start':
      return getCSSVar('--color-tint-start');
    case 'end':
      return getCSSVar('--color-tint-end');
    case 'path':
      return getCSSVar('--color-tint-path');
    case 'cycle':
      return getCSSVar('--color-tint-cycle');
    case 'visited':
      return getCSSVar('--color-tint-visited');
    case 'default':
    default:
      return getCSSVar('--color-node-stroke');
  }
}

// ============================================================================
// Glass nodes (a theme's option: every strength 0 draws nodes as they are)
// ============================================================================

/**
 * A node drawn as a painted glass bead, and selection or focus as a soft glow round the rim, as the
 * theme's tokens ask (`--node-glass-*`, `--node-halo*`). Null when the theme asks for neither, so a
 * renderer then draws exactly what it always has. Read by both renderers (and the export, through
 * the SVG), so they agree.
 */
export interface NodeGlass {
  /** The state's hue brightening toward the rim, inside the body (0–1). */
  rim: number;
  /** A sliver of light along the upper rim (0–1), in its colour. */
  gloss: number;
  glossColor: string;
  /** A soft shade toward the bottom (0–1), in its colour. */
  shade: number;
  shadeColor: string;
  /** The glow round a selected node: its width (graph px, 0 = the hard ring), opacity at the rim (0–1) and colour. */
  halo: number;
  haloOpacity: number;
  haloColor: string;
}
const strength = (name: string, max = 1) => {
  const value = parseFloat(getCSSVar(name));
  return value > 0 ? Math.min(max, value) : 0;
};
let glassRead: { generation: number; glass: NodeGlass | null } | null = null;
/** The theme's glass nodes, or null (the same object until the theme's colours are read again: for `useSyncExternalStore`). */
export function nodeGlass(): NodeGlass | null {
  if (glassRead && glassRead.generation === generation && cache.size > 0) return glassRead.glass;
  const rim = strength('--node-glass-rim');
  const gloss = strength('--node-glass-gloss');
  const shade = strength('--node-glass-shade');
  const haloOpacity = strength('--node-halo-opacity');
  const halo = haloOpacity > 0 ? strength('--node-halo', 40) : 0;
  const glass = rim || gloss || shade || halo ? {
    rim, gloss, shade, halo, haloOpacity,
    glossColor: getCSSVar('--node-glass-gloss-color'),
    shadeColor: getCSSVar('--node-glass-shade-color'),
    haloColor: getCSSVar('--node-halo-color'),
  } : null;
  glassRead = { generation, glass };
  return glass;
}

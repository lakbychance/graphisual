/**
 * UI-related constants.
 * Zoom, drag detection, timing values, and asset URLs.
 */

// Zoom configuration
export const ZOOM = {
  MIN: 0.5,
  MAX: 2,
  STEP: 0.25,
} as const;

// Drag detection threshold (pixels)
export const DRAG_THRESHOLD = 5;

// Timing values (ms)
export const TIMING = {
  DEBOUNCE: 300,
  POPUP_DELAY: 100,
  TOOLTIP_DELAY: 300,
  DEFAULT_VISUALIZATION_SPEED: 400,
  /** How long a playing run holds the step that shows Bellman-Ford's reply to a Run it answer, so it can be read. */
  REPLY_HOLD: 2500,
  /** How long Tidy's nodes take to glide to their new places (D87). */
  TIDY_GLIDE: 350,
} as const;

// Stroke pop animation for node selection and edge focus
export const STROKE_ANIMATION = {
  // Durations (seconds)
  DURATION: 0.15,
  POP_DURATION: 0.6,
  // Keyframe timing (when each keyframe is hit: start, peak, end)
  POP_TIMES: [0, 0.25, 1] as const,
  // Easing curve for pop effect
  POP_EASE: [0.2, 0, 0, 1] as const,
} as const;

// Node stroke widths for selection animation
export const NODE_STROKE = {
  DEFAULT: 1.5,
  SELECTED: 2.5,
  ACTIVE: 5,  // Peak of keyframe animation
} as const;


/**
 * How a node shows its algorithm state without relying on colour alone.
 * Read by the SVG renderer, the canvas renderer and (through the SVG) export,
 * so the three always agree.
 *   boost  extra outline width
 *   ring   a second, inner outline: solid or dashed
 */
export const NODE_STATE_MARK: Record<
  'default' | 'visited' | 'path' | 'cycle' | 'start' | 'end',
  { boost: number; ring: 'none' | 'solid' | 'dashed' }
> = {
  default: { boost: 0, ring: 'none' },
  visited: { boost: 0.75, ring: 'none' },
  path: { boost: 0, ring: 'solid' },
  start: { boost: 1.5, ring: 'none' },
  end: { boost: 1.5, ring: 'solid' },
  cycle: { boost: 0, ring: 'dashed' },
};

/**
 * A node as a painted glass bead, for a theme whose tokens ask for one (`nodeGlass` in the theme;
 * the strengths come from there). Read by both renderers, so they draw the same bead.
 *   RIM_FROM     where (fraction of the radius) the hue starts to brighten toward the rim
 *   SHADE_FROM   where (fraction of the height, from the top) the shade starts toward the bottom
 *   GLOSS_*      the sliver of light on the upper rim: inset from the rim, the arc it spans (degrees,
 *                centred on the top), its width at no strength and at full strength
 *   HALO_STOPS   the glow round a selected node: [fraction of its width out from the rim, share of its opacity]
 *   HALO_RIM     the selected node's rim under the glow (the pop peaks at HALO_PEAK)
 *   EDGE_HALO    a focused edge's glow: strokes under it, [extra width as a share of the glow's, share of its opacity]
 */
export const NODE_GLASS = {
  RIM_FROM: 0.55,
  SHADE_FROM: 0.45,
  GLOSS_INSET: 3,
  GLOSS_SPAN: 110,
  GLOSS_WIDTH: [1.5, 3] as const,
  HALO_STOPS: [[0, 1], [0.3, 0.45], [0.65, 0.12], [1, 0]] as const,
  HALO_RIM: 2,
  HALO_PEAK: 3.5,
  EDGE_HALO: [[1, 0.22], [0.5, 0.45]] as const,
  /** Across, in screen pixels: a bead this small or smaller shows no gleam and is left out; it fades in up to the second. */
  FADE: [20, 34] as const,
} as const;

/** The sliver of light's arc on a bead of radius `r` centred at (cx, cy): its ends, radius and width. */
export function glossArc(cx: number, cy: number, r: number, gloss: number) {
  const radius = Math.max(0, r - NODE_GLASS.GLOSS_INSET);
  const half = ((NODE_GLASS.GLOSS_SPAN / 2) * Math.PI) / 180;
  const [thin, wide] = NODE_GLASS.GLOSS_WIDTH;
  return {
    radius,
    x0: cx - radius * Math.sin(half),
    x1: cx + radius * Math.sin(half),
    y: cy - radius * Math.cos(half),
    /** Angles for a canvas arc (clockwise from +x): from the left end over the top to the right end. */
    from: -Math.PI / 2 - half,
    to: -Math.PI / 2 + half,
    width: thin + (wide - thin) * gloss,
  };
}

export const NODE_RING = {
  INSET: 5,
  WIDTH: 1.5,
  DASH: [3, 3],
} as const;

/**
 * Where a run has a node, drawn outside it (read by both renderers): a dashed ring while it waits
 * in the queue or stack, a solid ink ring while it is worked on. A node the run is done with is
 * filled pale instead, with a muted label (see `resolveNodeRunMark`).
 */
export const NODE_RUN_RING = {
  GAP: 6,
  WAITING_WIDTH: 2,
  WAITING_DASH: [5, 5],
  CURRENT_WIDTH: 3,
} as const;

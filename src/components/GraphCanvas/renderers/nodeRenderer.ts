/**
 * Node renderer for Canvas.
 * Draws nodes with gradients, strokes, crosshatch overlay, and labels.
 */

import type { GraphNode, NodeRunState } from "../../Graph/types";
import {
  type NodeColorState,
  getNodeGradientColors,
  getNodeStrokeColor,
  getCSSVar,
  nodeGlass,
  type NodeGlass,
} from "@/theme";
import { NODE_STROKE, NODE_STATE_MARK, NODE_RING, NODE_RUN_RING, NODE_GLASS, glossArc } from "../../../constants/ui";
import { NODE } from "../../../constants/graph";
import { graphFont } from "@/theme/graph-font";

interface NodeRenderOptions {
  isSelected: boolean;
  isHovered: boolean;
  colorState: NodeColorState;
  /** Where a run has the node: a ring while waiting or worked on, a pale fill once done (as in the SVG renderer). */
  runMark?: NodeRunState | null;
  scale?: number; // For entrance animation
  opacity?: number; // For entrance animation
  isEdgeCreateSource?: boolean; // Highlight during edge creation drag
  isEdgeCreateTarget?: boolean; // Highlight when hovering as edge target
  /**
   * The canvas's pixel scale for this frame (device pixel ratio x zoom). It is
   * the same for every node, so the render loop reads it once and passes it in.
   */
  pixelScale?: number;
  /**
   * The zoom the node is seen at, given by the Performance renderer (and its picture under the bars):
   * there a glass bead too small on screen to show its gleam is left out. Without it, it is always drawn.
   */
  screenZoom?: number;
}

// Cache for offscreen crosshatch pattern canvases
const crosshatchCache = new Map<string, HTMLCanvasElement>();

/**
 * Clear the crosshatch pattern cache.
 * Should be called when theme changes.
 */
export function invalidateCrosshatchCache(): void {
  crosshatchCache.clear();
}

/**
 * Draw the crosshatch pattern overlay for a node.
 * Matches SVG: single diagonal lines with sphere mask (lighter center, visible at edges).
 */
function drawCrosshatch(
  ctx: CanvasRenderingContext2D,
  node: GraphNode,
  radius: number,
  pixelScale: number
): void {
  // Create cache key based on radius and text color (for theme changes)
  // A theme sets the hatch strength; 0 means plain nodes (SVG default is 0.25).
  const strength = parseFloat(getCSSVar('--node-hatch-opacity'));
  if (!(strength > 0)) return;
  const size = Math.ceil(radius * 2);
  const color = getCSSVar('--color-text');
  // Rasterise at the canvas's real pixel scale (device pixel ratio x zoom) so the
  // lines stay as crisp as the SVG's; stepped to keep the cache small.
  const density = Math.min(4, Math.max(1, Math.ceil(pixelScale * 2) / 2));
  const cacheKey = `${size}-${color}-${strength}-${density}`;

  let patternCanvas = crosshatchCache.get(cacheKey);

  if (!patternCanvas) {
    // Create offscreen canvas for masked crosshatch
    patternCanvas = document.createElement('canvas');
    patternCanvas.width = Math.ceil(size * density);
    patternCanvas.height = Math.ceil(size * density);
    const pCtx = patternCanvas.getContext('2d')!;
    pCtx.scale(density, density);

    const center = size / 2;
    const r = radius;

    // Draw crosshatch pattern - SVG uses rotate(45) on vertical lines = bottom-left to top-right (/)
    // Same geometry as the SVG pattern: lines 3px apart (measured across the lines), 0.8px wide,
    // at the theme's opacity. The loop steps along x, so the step is 3 * sqrt(2).
    const spacing = 3 * Math.SQRT2;
    pCtx.strokeStyle = color;
    pCtx.lineWidth = 0.8;
    pCtx.globalAlpha = Math.min(1, strength);

    const bounds = r * 1.5;
    pCtx.beginPath();
    for (let i = -bounds; i <= bounds; i += spacing) {
      // Draw from bottom-left to top-right (/) to match SVG's rotated pattern
      pCtx.moveTo(center + i - bounds, center + bounds);
      pCtx.lineTo(center + i + bounds, center - bounds);
    }
    pCtx.stroke();

    // Apply sphere mask using destination-in
    // This keeps only the parts where the mask is opaque
    pCtx.globalCompositeOperation = 'destination-in';
    pCtx.globalAlpha = 1;

    // Radial gradient mask: transparent centre, opaque edges. The SVG mask is in
    // bounding-box units (box = 2r): cx/cy 35% is 0.3r up-left of centre, r 60% is 1.2r.
    const maskGradient = pCtx.createRadialGradient(
      center - r * 0.3,
      center - r * 0.3,
      0,
      center - r * 0.3,
      center - r * 0.3,
      r * 1.2
    );
    // SVG mask: 0% black (hidden), 40% #444 (partial), 100% white (visible)
    maskGradient.addColorStop(0, 'rgba(0,0,0,0)'); // Hidden at center
    maskGradient.addColorStop(0.4, 'rgba(0,0,0,0.27)'); // #444 ≈ 27% opacity
    maskGradient.addColorStop(1, 'rgba(0,0,0,1)'); // Visible at edges

    pCtx.beginPath();
    pCtx.arc(center, center, r, 0, Math.PI * 2);
    pCtx.fillStyle = maskGradient;
    pCtx.fill();

    // Clip to circle
    pCtx.globalCompositeOperation = 'destination-in';
    pCtx.beginPath();
    pCtx.arc(center, center, r, 0, Math.PI * 2);
    pCtx.fillStyle = 'black';
    pCtx.fill();

    crosshatchCache.set(cacheKey, patternCanvas);
  }

  // Draw the cached pattern at node position
  ctx.drawImage(
    patternCanvas,
    node.x - radius,
    node.y - radius,
    size,
    size
  );
}

// ── A theme's glass bead (`nodeGlass`): the SVG renderer's layers, painted the same way ─────────
/** A CSS colour at another opacity (the canvas reads any colour back as #rrggbb or rgba()). */
const tinted = new Map<string, string>();
let colourProbe: CanvasRenderingContext2D | null = null;
export function withAlpha(css: string, alpha: number): string {
  const key = `${css}|${alpha}`;
  let out = tinted.get(key);
  if (out) return out;
  colourProbe ??= document.createElement('canvas').getContext('2d');
  let r = 0, g = 0, b = 0, a = 1;
  if (colourProbe) {
    colourProbe.fillStyle = '#000';
    colourProbe.fillStyle = css;
    const read = String(colourProbe.fillStyle);
    if (read.startsWith('#')) {
      r = parseInt(read.slice(1, 3), 16);
      g = parseInt(read.slice(3, 5), 16);
      b = parseInt(read.slice(5, 7), 16);
    } else {
      const parts = read.slice(read.indexOf('(') + 1, -1).split(',').map(Number);
      [r, g, b] = parts;
      a = parts[3] ?? 1;
    }
  }
  out = `rgba(${r}, ${g}, ${b}, ${a * alpha})`;
  tinted.set(key, out);
  return out;
}

/** The bead's three layers, drawn into `ctx` around (x, y): the hue toward the rim, the shade toward the bottom, the sliver of light. */
function paintBead(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, radius: number, glass: NodeGlass, hue: string): void {
  if (glass.rim > 0 || glass.shade > 0) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (glass.rim > 0) {
      const rim = ctx.createRadialGradient(x, y, 0, x, y, radius);
      rim.addColorStop(NODE_GLASS.RIM_FROM, withAlpha(hue, 0));
      rim.addColorStop(1, withAlpha(hue, glass.rim));
      ctx.fillStyle = rim;
      ctx.fill();
    }
    if (glass.shade > 0) {
      const shade = ctx.createLinearGradient(0, y - radius, 0, y + radius);
      shade.addColorStop(NODE_GLASS.SHADE_FROM, withAlpha(glass.shadeColor, 0));
      shade.addColorStop(1, withAlpha(glass.shadeColor, glass.shade));
      ctx.fillStyle = shade;
      ctx.fill();
    }
  }
  const arc = glossArc(x, y, radius, glass.gloss);
  if (glass.gloss > 0 && arc.radius > 0) {
    // Across the arc's own width, as the SVG's gradient spans the arc's box.
    const gloss = ctx.createLinearGradient(arc.x0, 0, arc.x1, 0);
    gloss.addColorStop(0, withAlpha(glass.glossColor, 0));
    gloss.addColorStop(0.5, withAlpha(glass.glossColor, glass.gloss));
    gloss.addColorStop(1, withAlpha(glass.glossColor, 0));
    ctx.beginPath();
    ctx.arc(x, y, arc.radius, arc.from, arc.to);
    ctx.strokeStyle = gloss;
    ctx.lineWidth = arc.width;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
}

/**
 * Each bead painted once, at the canvas's pixel scale (stepped, as the crosshatch is), and placed as
 * one image per node per frame: a large graph in the fast view makes no gradients while it moves.
 * Let go of when the theme's glass changes.
 */
const beadSprites = new Map<string, HTMLCanvasElement | ImageBitmap>();
let beadsFor: NodeGlass | null = null;
function forgetBeads(): void {
  for (const sprite of beadSprites.values()) if (!(sprite instanceof HTMLCanvasElement)) sprite.close();
  beadSprites.clear();
}
function drawBead(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, glass: NodeGlass, hue: string, pixelScale: number): void {
  if (beadsFor !== glass) {
    forgetBeads();
    beadsFor = glass;
  }
  const density = Math.min(4, Math.max(1, Math.ceil(pixelScale * 2) / 2));
  const key = `${hue}|${radius}|${density}`;
  let sprite = beadSprites.get(key);
  if (!sprite) {
    // (A node growing in or out changes size every frame: those sizes are drawn straight, not kept.)
    if (beadSprites.size > 64) forgetBeads();
    // Kept as a bitmap where the browser can make one: the cheapest image to place, 200 times a frame.
    const side = Math.ceil(radius * 2 * density);
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(side, side) : Object.assign(document.createElement('canvas'), { width: side, height: side });
    const s = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!s) return paintBead(ctx, x, y, radius, glass, hue);
    s.scale(density, density);
    paintBead(s, side / density / 2, side / density / 2, radius, glass, hue);
    sprite = canvas instanceof HTMLCanvasElement ? canvas : canvas.transferToImageBitmap();
    beadSprites.set(key, sprite);
  }
  const size = sprite.width / density;
  ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
}

/** The glow round a selected node, under it: brightest at the rim, fading outward. */
function drawHalo(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, glass: NodeGlass): void {
  const halo = ctx.createRadialGradient(x, y, radius, x, y, radius + glass.halo);
  for (const [at, share] of NODE_GLASS.HALO_STOPS) halo.addColorStop(at, withAlpha(glass.haloColor, glass.haloOpacity * share));
  ctx.beginPath();
  ctx.arc(x, y, radius + glass.halo, 0, Math.PI * 2);
  ctx.fillStyle = halo;
  ctx.fill();
}

/**
 * Draw a single node.
 */
export function drawNode(
  ctx: CanvasRenderingContext2D,
  node: GraphNode,
  options: NodeRenderOptions
): void {
  const {
    isSelected,
    isHovered,
    colorState,
    runMark = null,
    scale = 1,
    opacity = 1,
    isEdgeCreateSource = false,
    isEdgeCreateTarget = false,
    pixelScale = Math.abs(ctx.getTransform().a),
    screenZoom,
  } = options;

  // Apply animation transforms and hover scale
  const hoverScale = isHovered ? NODE.HOVER_SCALE : 1;
  const radius = node.r * scale * hoverScale;
  if (radius <= 0 || opacity <= 0) return;

  ctx.save();
  ctx.globalAlpha = opacity;

  // Edge creation highlight - draw hit area circle FIRST (behind node) like SVG
  if (isEdgeCreateSource || isEdgeCreateTarget) {
    const hitAreaRadius = radius + NODE.HIT_AREA_PADDING;

    ctx.beginPath();
    ctx.arc(node.x, node.y, hitAreaRadius, 0, Math.PI * 2);

    // Fill with accent glow
    ctx.fillStyle = getCSSVar('--color-accent-form-glow');
    ctx.fill();

    // Stroke - dashed for source, solid for target
    ctx.strokeStyle = getCSSVar('--color-accent-form');
    ctx.lineWidth = 1.5;
    if (isEdgeCreateSource) {
      ctx.setLineDash([4, 3]);
    }
    ctx.stroke();
    ctx.setLineDash([]); // Reset dash
  }

  const glass = nodeGlass();
  const halo = isSelected && !!glass && glass.halo > 0;
  // A theme's glow round a selected node, under it (round the node's own radius, as the SVG's).
  if (halo) drawHalo(ctx, node.x, node.y, node.r * scale, glass);

  // Drop shadow - matches SVG: drop-shadow(1.5px 1.5px 3px ...)
  ctx.shadowColor = getCSSVar('--node-shadow-color');
  ctx.shadowBlur = 4; // Canvas blur ~= CSS blur * 1.3
  ctx.shadowOffsetX = 1.5;
  ctx.shadowOffsetY = 1.5;

  // Main circle: the same flat fill the SVG renderer uses (the gradient's mid colour)
  ctx.beginPath();
  ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
  const isDone = runMark === 'done';
  ctx.fillStyle = isDone ? getCSSVar('--color-state-done') : getNodeGradientColors(colorState).mid;
  ctx.fill();

  // Clear shadow for stroke
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  // Stroke - highlight for selection
  const strokeColor = isSelected
    ? getCSSVar(halo ? '--node-halo-color' : '--color-accent-form')
    : getNodeStrokeColor(colorState);
  const stateMark = NODE_STATE_MARK[colorState];
  const strokeWidth = isSelected ? (halo ? NODE_GLASS.HALO_RIM : NODE_STROKE.SELECTED) : NODE_STROKE.DEFAULT + stateMark.boost;

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = strokeWidth;
  ctx.stroke();

  // A theme's glass bead: the hue toward the rim, the shade toward the bottom, a sliver of light on the upper rim.
  // In the Performance renderer, zoomed out until it is too small to see (a large graph opens at that size), it is
  // left out; it fades on the way, so no zoom step shows it go.
  const [faint, full] = NODE_GLASS.FADE;
  const shown = screenZoom === undefined ? 1 : Math.min(1, Math.max(0, (2 * radius * screenZoom - faint) / (full - faint)));
  if (glass && shown >= 0.05 && (glass.rim > 0 || glass.shade > 0 || glass.gloss > 0)) {
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * shown;
    if (scale === 1) drawBead(ctx, node.x, node.y, radius, glass, getNodeStrokeColor(colorState), pixelScale);
    else paintBead(ctx, node.x, node.y, radius, glass, getNodeStrokeColor(colorState));
    ctx.globalAlpha = alpha;
  }

  // Inner ring for states that carry one (matches the SVG renderer)
  if (stateMark.ring !== 'none' && radius > NODE_RING.INSET) {
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius - NODE_RING.INSET, 0, Math.PI * 2);
    ctx.strokeStyle = getNodeStrokeColor(colorState);
    ctx.lineWidth = NODE_RING.WIDTH;
    if (stateMark.ring === 'dashed') ctx.setLineDash([...NODE_RING.DASH]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Crosshatch overlay (a done node is flat)
  if (!isDone) drawCrosshatch(ctx, node, radius, pixelScale);

  // Run ring: dashed while the node waits in the queue or stack, solid ink while it is worked on
  if (runMark === 'waiting' || runMark === 'current') {
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.r * scale + NODE_RUN_RING.GAP, 0, Math.PI * 2);
    ctx.strokeStyle = getCSSVar(runMark === 'current' ? '--color-state-current' : '--color-state-waiting');
    ctx.lineWidth = runMark === 'current' ? NODE_RUN_RING.CURRENT_WIDTH : NODE_RUN_RING.WAITING_WIDTH;
    if (runMark === 'waiting') ctx.setLineDash([...NODE_RUN_RING.WAITING_DASH]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();

  // Label (drawn without transforms affecting it)
  drawNodeLabel(ctx, node, radius, isDone ? '--color-state-done-text' : '--color-text');
}

/**
 * Draw node label (ID number).
 */
function drawNodeLabel(
  ctx: CanvasRenderingContext2D,
  node: GraphNode,
  _radius: number,
  colorVar: string
): void {
  // Match SVG: text-xs (12px) on desktop
  const fontSize = 12;

  ctx.save();
  ctx.font = graphFont('bold', fontSize);
  ctx.fillStyle = getCSSVar(colorVar);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // +1: canvas 'middle' sits a pixel higher than the SVG label's 'central' baseline.
  ctx.fillText(node.label || node.id.toString(), node.x, node.y + 1);
  ctx.restore();
}

/**
 * Draw edge connectors (small circles at node edges).
 * Matches SVG: gradient fill, node-stroke color, drop shadow.
 */
export function drawConnectors(
  ctx: CanvasRenderingContext2D,
  node: GraphNode,
  visible: boolean
): void {
  if (!visible) return;

  // Match SVG CONNECTOR constants
  const offset = 8; // CONNECTOR.OFFSET
  const radius = 5; // CONNECTOR.RADIUS
  const positions = [
    { x: node.x, y: node.y - node.r - offset }, // top
    { x: node.x + node.r + offset, y: node.y }, // right
    { x: node.x, y: node.y + node.r + offset }, // bottom
    { x: node.x - node.r - offset, y: node.y }, // left
  ];

  ctx.save();

  // Match SVG: stroke with node-stroke color, width 1
  ctx.strokeStyle = getCSSVar('--color-node-stroke');
  ctx.lineWidth = 1;

  // Match SVG: drop shadow
  ctx.shadowColor = getCSSVar('--node-shadow-color');
  ctx.shadowBlur = 2;
  ctx.shadowOffsetX = 1.5;
  ctx.shadowOffsetY = 1.5;

  for (const pos of positions) {
    // Create gradient for each connector (matching nodeGradientDefault)
    const gradient = ctx.createLinearGradient(
      pos.x - radius,
      pos.y - radius,
      pos.x + radius,
      pos.y + radius
    );
    const colors = getNodeGradientColors('default');
    gradient.addColorStop(0, colors.start);
    gradient.addColorStop(0.5, colors.mid);
    gradient.addColorStop(1, colors.end);

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Clear shadow for stroke
    ctx.shadowColor = 'transparent';
    ctx.stroke();

    // Restore shadow for next connector
    ctx.shadowColor = getCSSVar('--node-shadow-color');
  }

  ctx.restore();
}

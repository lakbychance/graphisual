import { useSyncExternalStore } from "react";
import { projectDistance } from "@ui-sdk/core/gesture";
import { Body, wake, type Sim } from "@/components/ui-sdk/physics/engine";
import { looseGravity, looseSlack, Mass, Rope } from "@/components/ui-sdk/physics/graph";
import { edgeOf, glideOf, intensityOf, springOf, type EdgeMaterial } from "@/components/ui-sdk/physics/material";
import { calculateAccurateCoords, getControlPoint } from "@/utils/geometry/calc";
import type { GraphNode } from "@/components/Graph/types";
import { playPressSound } from "@/components/ui-sdk/press-sound";
import { useGraphStore } from "@/store/graphStore";

/**
 * Physical motion for the live graph, shared by the SVG and canvas renderers.
 *
 * The graph store stays the single source of truth for where nodes are. This
 * module sits between the pointer and the store:
 *
 *   nodes   a dragged node is a mass sprung to the pointer; its position is
 *           written to the store every frame, and a theme may let it slide on
 *           after it is let go
 *   edges   while an end of an edge is moving, the middle of the line arrives
 *           late; that offset (its "bow") is published for the renderers to
 *           bend the line by, and disappears once the line has settled
 *   draft   the edge being drawn, as a thread, a wire, a ruled pen line or a
 *           strand of something poured (full where it leaves its node, thinning
 *           to a drop at its end, which runs into a node it catches and is drawn
 *           back into its own node when let go in empty space), published as a
 *           shape both renderers can stroke; when it connects
 *           it becomes the edge: the edge starts in the shape, at the end point
 *           and with the dashes the line had, and settles into itself
 *   leaving a deleted node lingers for a moment as a ghost that goes the way
 *           it came in that theme, while each edge it held is let go and
 *           recoils into the node at its other end
 *
 * Everything is in the material of the theme the canvas sits in (`--phys-*`
 * tokens). Outside a `[data-physics]` scope, inside a `[data-no-physics]` one
 * (the Performance renderer), or with reduced motion, every call falls
 * through to the exact behaviour: the node goes where the pointer
 * is, lines stay straight, and nothing moves after the pointer lets go.
 */

interface Point { x: number; y: number }

/** The line being drawn: `line` and `quad` are 2 and 3 points; `rope` is a run of points to smooth through. */
export interface DraftShape {
  kind: "line" | "quad" | "rope";
  /** x, y pairs. For `quad` the middle pair is the control point. */
  points: number[];
  /** A strand (a `quad`): a filled body to draw along the line instead of a dashed stroke (`strandPath`). */
  strand?: StrandShape;
}

/** The body of a strand, in graph units. */
export interface StrandShape {
  /** How far its node's rim is from where the line starts (the node's centre). */
  rim: number;
  /** Its width where it leaves its node, narrowing to `neck` toward its end. */
  width: number;
  neck: number;
  /** The radius of the drop at its end. */
  drop: number;
  /** 0 … 1: how far the drop has run into a node it caught. */
  join: number;
}

/** How far the middle of a line may bow, as a fraction of its length. */
const MAX_BOW = 0.2;

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** A just-drawn edge has its own motion, so an edge already running the other way between the same nodes is left alone. */
const drawnKey = (from: number, to: number) => `${from}>${to}`;

const simulated = (el: Element | null): el is Element =>
  !!el?.closest("[data-physics]") &&
  !el.closest("[data-no-physics]") &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ---------- state ---------- */

interface MovingNode { id: number; mass: Mass; held: boolean; lastX: number; lastY: number }
/** An edge that was just drawn and is still turning from the drafted line into itself. */
interface Fresh {
  /** 1 while it still looks like the dashed draft, 0 once it is the edge. */
  draft: Body;
  /**
   * How far its far end is from the rim of the node it will rest on, settling to nothing. Kept as
   * an offset, not a position, so the end stays on the node if the node is moved meanwhile.
   */
  end: Mass;
  /** The dashes have closed and the far end has arrived. */
  settled: boolean;
}
/** `drawn` marks the motion of one edge that was just drawn (from `a` to `b`), not of every edge between the two nodes. */
interface MovingEdge { a: number; b: number; mid: Mass; drawn?: true; fresh?: Fresh }

/** What a renderer bends an edge by. The last two are only there just after the edge was drawn. */
export interface EdgeBow extends Point {
  /** How much of the draft's dashes are left: 1 is the draft's dashed stroke, 0 (or absent) is solid. */
  draft?: number;
  /** How far the far end still is from where it will rest. */
  end?: Point;
}
interface Draft {
  el: Element;
  start: Point;
  pointer: Point;
  snap: Point | null;
  tip: Mass;
  rope: Rope | null;
  mid: Mass | null;
  slack: Body;
  cancelling: boolean;
  material: EdgeMaterial;
  strand: Strand | null;
  /** Drawn on a surface that is otherwise exact: its tip stays under the hand and it makes no sound, as a ruled line there; only its body flows. */
  exact: boolean;
}

/** What a strand has besides its tip and its (viscous) middle. */
interface Strand {
  /** Its node's radius. */
  rim: number;
  /** 0 … 1: the drop running into a node it caught (and back out when it lets go). */
  join: Body;
  /**
   * Once it has connected, 1 … 0: how much of the strand is left over the edge it became. The edge is
   * drawn under it from the moment it connects; the strand thins away on top of it.
   */
  fill: Body | null;
  /** The edge it became, which it lies along while it thins away. */
  edge: { from: number; to: number } | null;
}

/** A deleted node on its way out: `life` runs from 1 (as it was) to 0 (gone). */
interface Ghost { node: GraphNode; life: Body; from: number }
/** An edge whose far node was deleted, drawing back into the node that is left. */
interface Recoil {
  start: Point;
  tip: Mass;
  rope: Rope | null;
  mid: Mass | null;
  slack: Body;
  material: EdgeMaterial;
}
export interface LeavingNode { id: number; x: number; y: number; r: number; label: string; scale: number; opacity: number }
export interface Leaving { nodes: LeavingNode[]; edges: DraftShape[] }

const ghosts: Ghost[] = [];
const recoils: Recoil[] = [];
let leaving: Leaving | null = null;
/** The SVG the graph is drawn on, while the standard renderer is mounted. */
let surface: Element | null = null;

const nodes = new Map<number, MovingNode>();
const edges = new Map<string, MovingEdge>();
let draft: Draft | null = null;
let edgeMaterial: EdgeMaterial | null = null;

/** What the renderers read. Objects are replaced, never mutated, so they work as snapshots. */
const bows = new Map<string, EdgeBow>();
let draftShape: DraftShape | null = null;
let frame = 0;

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const positionOf = (id: number): Point | undefined => useGraphStore.getState().data.nodes.find((node) => node.id === id);

/* ---------- the simulation ---------- */

const motion: Sim = {
  step(dt) {
    let moving = false;
    for (const node of nodes.values()) moving = node.mass.step(dt) || node.held || moving;

    for (const edge of edges.values()) {
      moving = edge.mid.step(dt) || moving;
      if (edge.fresh) {
        const closing = edge.fresh.draft.step(dt);
        const arriving = edge.fresh.end.step(dt);
        edge.fresh.settled = !closing && !arriving;
        moving = closing || arriving || moving;
      }
    }

    if (draft) {
      moving = true;
      const { tip, start } = draft;
      if (draft.cancelling) tip.to(start.x, start.y);
      else if (draft.snap) tip.to(draft.snap.x, draft.snap.y);
      else tip.to(draft.pointer.x, draft.pointer.y);
      if (draft.exact && !draft.snap && !draft.cancelling) tip.jump(draft.pointer.x, draft.pointer.y);
      else tip.step(dt);
      if (draft.strand) {
        draft.strand.join.step(dt);
        draft.strand.fill?.step(dt);
      }
      if (draft.rope && !draft.snap && !draft.cancelling) draft.slack.target = looseSlack(draft.material.slack, tip);
      draft.slack.step(dt);
      const span = Math.hypot(tip.x - start.x, tip.y - start.y);
      if (draft.rope) draft.rope.step(dt, start, tip, span * (1 + Math.max(0, draft.slack.x)), looseGravity(draft.material, draft.slack.x), 5);
      else if (draft.mid) {
        draft.mid.to((start.x + tip.x) / 2, (start.y + tip.y) / 2);
        draft.mid.step(dt);
      }
      if ((draft.cancelling && span < 3) || (draft.strand?.fill && draft.strand.fill.x < 0.03)) draft = null;
    }

    for (let i = ghosts.length - 1; i >= 0; i--) {
      moving = true;
      const ghost = ghosts[i];
      ghost.life.step(dt);
      if (ghost.life.x < 0.02) ghosts.splice(i, 1);
    }
    for (let i = recoils.length - 1; i >= 0; i--) {
      moving = true;
      const recoil = recoils[i];
      const { start, tip } = recoil;
      tip.to(start.x, start.y);
      tip.step(dt);
      recoil.slack.step(dt);
      const span = Math.hypot(tip.x - start.x, tip.y - start.y);
      if (recoil.rope) recoil.rope.step(dt, start, tip, span * (1 + Math.max(0, recoil.slack.x)), recoil.material.gravity, 5);
      else if (recoil.mid) {
        recoil.mid.to((start.x + tip.x) / 2, (start.y + tip.y) / 2);
        recoil.mid.step(dt);
      }
      if (span < 3) recoils.splice(i, 1);
    }
    return moving;
  },

  render() {
    // Nodes: hand this frame's positions to the store, which redraws both renderers.
    const { moveNode } = useGraphStore.getState();
    for (const node of nodes.values()) {
      const { x, y } = node.mass;
      if (Math.abs(x - node.lastX) > 0.01 || Math.abs(y - node.lastY) > 0.01) {
        node.lastX = x;
        node.lastY = y;
        moveNode(node.id, x, y);
      }
    }

    // Edges: aim each middle at where the straight line now puts it, and publish how far behind it is.
    const gain = Math.min(1, edgeMaterial?.intensity ?? 0);
    for (const [key, edge] of edges) {
      const a = positionOf(edge.a);
      const b = positionOf(edge.b);
      // A drawn edge that has since been deleted, reversed or made undirected is no longer the line that was drawn.
      const gone = edge.drawn && !useGraphStore.getState().data.edges.get(edge.a)?.some((e) => e.to === edge.b && e.type === "directed");
      if (!a || !b || gone) {
        edges.delete(key);
        bows.delete(key);
        continue;
      }
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      edge.mid.to(mx, my);
      const bx = (edge.mid.x - mx) * gain;
      const by = (edge.mid.y - my) * gain;
      const limit = Math.hypot(b.x - a.x, b.y - a.y) * MAX_BOW;
      const size = Math.hypot(bx, by);
      // Done turning into the edge once it has settled and its bend is one an ordinary edge could have.
      if (edge.fresh?.settled && size <= limit) edge.fresh = undefined;
      const bow: EdgeBow = { x: bx, y: by };
      if (edge.fresh) {
        // Not limited while fresh: it has to start in exactly the shape the drafted line had.
        bow.draft = Math.max(0, Math.min(1, edge.fresh.draft.x));
        bow.end = { x: edge.fresh.end.x, y: edge.fresh.end.y };
      } else if (size > limit && size > 0) {
        bow.x *= limit / size;
        bow.y *= limit / size;
      }
      bows.set(key, bow);
    }

    draftShape = draft ? shapeOf(draft) : null;
    leaving = ghosts.length > 0 || recoils.length > 0
      ? {
          nodes: ghosts.map(({ node, life, from }) => ({
            id: node.id,
            x: node.x,
            y: node.y,
            r: node.r,
            label: node.label || String(node.id),
            scale: from + (1 - from) * life.x,
            opacity: Math.max(0, Math.min(1, life.x)),
          })),
          edges: recoils.map(shapeOf),
        }
      : null;
    frame++;
    for (const listener of listeners) listener();
  },

  rest() {
    // Everything has settled: forget the moving parts, and the renderers go back to plain geometry.
    for (const [id, node] of nodes) if (!node.held) nodes.delete(id);
    edges.clear();
    bows.clear();
    leaving = null;
    frame++;
    for (const listener of listeners) listener();
  },
};

function shapeOf({ start, tip, rope, mid, material, strand }: Pick<Draft, "start" | "tip" | "rope" | "mid" | "material"> & { strand?: Strand | null }): DraftShape {
  if (strand) return strandOf(start, tip, mid, material, strand);
  if (rope) {
    const points: number[] = [];
    for (let i = 0; i < rope.n; i++) points.push(rope.x[i], rope.y[i]);
    return { kind: "rope", points };
  }
  if (mid) {
    const mx = (start.x + tip.x) / 2;
    const my = (start.y + tip.y) / 2;
    const gain = Math.min(1, material.intensity);
    return { kind: "quad", points: [start.x, start.y, mx + 2 * (mid.x - mx) * gain, my + 2 * (mid.y - my) * gain, tip.x, tip.y] };
  }
  return { kind: "line", points: [start.x, start.y, tip.x, tip.y] };
}

/** Widths of a strand as designed (`swell` 1), in graph units: where it leaves its node, its neck, its drop. */
const STRAND_WIDTH = 8;
const STRAND_NECK = 1.8;
const STRAND_DROP = 3.4;
/** Length of visible strand over which it keeps its full width: a longer one is drawn thinner, down to 60%. */
const STRAND_POUR = 140;
/** Tip speed (px/s) at which a strand is pulled thinnest (by a quarter). */
const STRAND_STRETCH_SPEED = 2000;

/**
 * How far a strand's middle is from the straight line, and how fast it moves: only across the line, and
 * at most `MAX_BOW` of its length. (Its middle lagging along the line, as when it is drawn back in
 * fast, bends nothing: let through, the curve would fold back past its own end.)
 */
function strandBend(start: Point, tip: Point, mid: Mass, gain: number): { x: number; y: number; vx: number; vy: number } {
  const dx = tip.x - start.x;
  const dy = tip.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return { x: 0, y: 0, vx: 0, vy: 0 };
  const nx = -dy / length;
  const ny = dx / length;
  const across = ((mid.x - (start.x + tip.x) / 2) * nx + (mid.y - (start.y + tip.y) / 2) * ny) * gain;
  const bend = Math.max(-MAX_BOW * length, Math.min(MAX_BOW * length, across));
  const speed = (mid.bx.v * nx + mid.by.v * ny) * gain;
  return { x: nx * bend, y: ny * bend, vx: nx * speed, vy: ny * speed };
}

function strandOf(start: Point, tip: Mass, mid: Mass | null, material: EdgeMaterial, strand: Strand): DraftShape {
  const mx = (start.x + tip.x) / 2;
  const my = (start.y + tip.y) / 2;
  const bend = mid ? strandBend(start, tip, mid, Math.min(1, material.intensity)) : { x: 0, y: 0 };
  let points = [start.x, start.y, mx + 2 * bend.x, my + 2 * bend.y, tip.x, tip.y];
  const a = strand.edge && positionOf(strand.edge.from);
  const b = strand.edge && positionOf(strand.edge.to);
  if (strand.edge && a && b) {
    // Connected: it lies along the edge it became, as that edge is drawn this frame (Edge.tsx), so it thins away into it.
    const bow = bowOf(strand.edge.from, strand.edge.to);
    const rim = calculateAccurateCoords(a.x, a.y, b.x, b.y);
    const x2 = rim.tempX + (bow?.end?.x ?? 0);
    const y2 = rim.tempY + (bow?.end?.y ?? 0);
    const control = getControlPoint(a.x, a.y, x2, y2);
    points = [a.x, a.y, control.cx + 2 * (bow?.x ?? 0), control.cy + 2 * (bow?.y ?? 0), x2, y2];
  }
  const swell = material.swell ?? 1;
  const fill = strand.fill ? Math.max(0, Math.min(1, strand.fill.x)) : 1;
  // It holds about as much as it did when it started: drawn longer, it gets thinner; pulled fast, it stretches thinner still.
  const visible = Math.max(1, Math.hypot(tip.x - start.x, tip.y - start.y) - strand.rim);
  const pour = 0.6 + 0.4 * Math.min(1, STRAND_POUR / visible);
  const stretch = 1 - 0.25 * Math.min(1, Math.hypot(tip.bx.v, tip.by.v) / STRAND_STRETCH_SPEED);
  const join = Math.max(0, Math.min(1.3, strand.join.x));
  return {
    kind: "quad",
    points,
    strand: {
      rim: strand.rim,
      width: STRAND_WIDTH * swell * pour * stretch * fill,
      neck: STRAND_NECK * stretch * fill,
      drop: STRAND_DROP * swell * (1 - 0.35 * Math.min(1, join)) * fill,
      join: join * fill,
    },
  };
}

/** Give every edge touching `ids` a mass at its middle, so it can lag when those nodes move. */
function exciteEdges(el: Element, ids: Iterable<number>): void {
  edgeMaterial = edgeOf(el);
  if (edgeMaterial.model === "pen" || edgeMaterial.model === "strand" || edgeMaterial.intensity === 0) return; // a ruled line has no mass, and a strand only flows while it is drawn
  const moved = new Set(ids);
  const { nodes: all, edges: byNode } = useGraphStore.getState().data;
  const at = new Map(all.map((node) => [node.id, node]));
  byNode.forEach((list, from) => {
    for (const edge of list) {
      if (!moved.has(from) && !moved.has(edge.to)) continue;
      const key = pairKey(from, edge.to);
      if (edges.has(key) || edges.has(drawnKey(from, edge.to))) continue; // a just-drawn edge already has its own
      const a = at.get(from);
      const b = at.get(edge.to);
      if (!a || !b) continue;
      edges.set(key, { a: from, b: edge.to, mid: new Mass((a.x + b.x) / 2, (a.y + b.y) / 2).spring(edgeMaterial!.spring) });
    }
  });
}

/* ---------- nodes ---------- */

/** Drag node `id` toward (x, y). `el` is the canvas it lives on, which decides the material. */
export function dragNode(el: Element | null, id: number, x: number, y: number): void {
  if (!simulated(el)) {
    useGraphStore.getState().moveNode(id, x, y);
    return;
  }
  let node = nodes.get(id);
  if (!node || !node.held) {
    const from = positionOf(id);
    if (!from) return;
    node ??= { id, mass: new Mass(from.x, from.y), held: true, lastX: from.x, lastY: from.y };
    node.held = true;
    node.mass.spring(springOf(el, "node"));
    nodes.set(id, node);
    exciteEdges(el, [id]);
  }
  node.mass.to(x, y);
  wake(motion);
}

/** Let go of node `id`. If the theme's surface allows, it slides on as far as its speed carries it. */
export function releaseNode(el: Element | null, id: number): void {
  const node = nodes.get(id);
  if (!node) return;
  node.held = false;
  const glide = el ? glideOf(el) : 0;
  if (glide > 0) {
    const { bx, by } = node.mass;
    node.mass.spring({ response: 0.42, damping: 1, bounce: 0 });
    node.mass.to(bx.x + projectDistance(bx.v / 1000, glide), by.x + projectDistance(by.v / 1000, glide));
  }
  wake(motion);
}

/** Nodes are about to be moved directly (a group drag): let the edges touching them lag behind. */
export function nodesMoving(el: Element | null, ids: number[]): void {
  if (!simulated(el)) return;
  exciteEdges(el, ids);
  wake(motion);
}

/* ---------- drawing an edge ---------- */

const EXACT = { response: 0.01, damping: 1, bounce: 0 };
const UNDER_THE_HAND = { response: 0.05, damping: 1, bounce: 0 };
/** The tip of a material that has its own spring (a pen, a strand) follows the hand with it; the others are carried under the hand. */
const tipped = (material: EdgeMaterial) => material.model === "pen" || material.model === "strand";

/** Start drawing a line from `start` (where it leaves its node; `radius` is that node's). */
export function beginDraft(el: Element | null, start: Point, pointer: Point, radius = 0): void {
  if (!el) return;
  const reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // A theme whose drawn edge is a strand draws it in both views: on a surface that is otherwise exact
  // (the Performance renderer's canvas), the line being drawn still flows as a strand; nothing else moves there.
  const surface: Element = el;
  const simulating = simulated(el);
  const poured = !simulating && !reduced && !!surface.closest("[data-physics]") ? edgeOf(surface) : null;
  const live = simulating || poured?.model === "strand";
  const material: EdgeMaterial = live
    ? (poured ?? edgeOf(el))
    : { model: "pen", spring: EXACT, slack: 0, gravity: 0, intensity: 0 };
  const loose = !live ? EXACT : tipped(material) ? material.spring : UNDER_THE_HAND;
  const tip = new Mass(pointer.x, pointer.y).spring(loose);
  // With reduced motion a strand keeps its shape but not its motion: it is drawn exactly where the hand is,
  // its drop joins a node at once, and it goes at once when let go.
  const still = !live && reduced ? edgeOf(surface) : null;
  if (still?.model === "strand") material.swell = still.swell;
  const strand = material.model === "strand" || still?.model === "strand";
  // A strand's middle is viscous: it follows the line a little late and settles with a soft give.
  const viscous = { response: material.spring.response * 2, damping: Math.max(0.6, material.spring.damping - 0.15), bounce: 0 };
  draft = {
    el,
    start: { ...start },
    pointer: { ...pointer },
    snap: null,
    tip,
    rope: material.model === "thread" ? new Rope(start, tip) : null,
    mid: material.model === "wire" || (strand && live)
      ? new Mass((start.x + pointer.x) / 2, (start.y + pointer.y) / 2).spring(strand ? viscous : material.spring)
      : null,
    slack: new Body(0, 0.0005).spring({ response: 0.16, damping: 0.7, bounce: 0 }),
    cancelling: false,
    material,
    strand: strand ? { rim: radius, join: new Body(0, 0.002).spring({ response: 0.2, damping: 0.7, bounce: 0 }), fill: null, edge: null } : null,
    exact: poured?.model === "strand",
  };
  draftShape = shapeOf(draft);
  wake(motion);
}

/** Move the loose end. `snap` is the point on a node the line may attach to, when it is over one. */
export function aimDraft(pointer: Point, snap: Point | null): void {
  if (!draft || draft.cancelling || draft.strand?.fill) return;
  draft.pointer = { ...pointer };
  const live = draft.material.intensity > 0 || draft.material.model !== "pen";
  if (!live) {
    draft.tip.jump(pointer.x, pointer.y);
    if (draft.strand) draft.strand.join.x = draft.strand.join.target = snap ? 1 : 0;
  } else if (!!snap !== !!draft.snap) {
    // Caught: the end is pulled onto the node in the material's own spring, and a thread pulls taut.
    draft.tip.spring(snap || tipped(draft.material) ? draft.material.spring : UNDER_THE_HAND);
    if (snap) draft.slack.target = 0;
    if (draft.strand) draft.strand.join.target = snap ? 1 : 0;
    if (snap && !draft.exact) playPressSound(draft.el, "tick", 0.8);
  }
  draft.snap = live && snap ? { ...snap } : null;
  wake(motion);
}

/**
 * Let go of the line. With `connected` (the ids of the edge it has just become) the line turns into
 * that edge and settles straight from whatever shape it had; otherwise it is drawn back into its node.
 */
export function endDraft(connected?: { from: number; to: number }): void {
  const current = draft;
  if (!current || current.strand?.fill) return;
  const live = current.material.intensity > 0 || current.material.model !== "pen";
  if (connected) {
    const speed = Math.hypot(current.tip.bx.v, current.tip.by.v);
    if (live && !current.exact) playPressSound(current.el, "latch", Math.max(0.6, Math.min(1.2, 0.6 + speed / 1500)));
    const a = positionOf(connected.from);
    const b = positionOf(connected.to);
    const gain = Math.min(1, current.material.intensity);
    if (a && b && live && gain > 0) {
      // The line becomes the edge: the edge starts where the line was (its middle, its far end, its
      // dashes) and moving as fast, and settles from there into its own shape.
      edgeMaterial = current.material;
      const { start, tip, material } = current;
      const cx = (start.x + tip.x) / 2;
      const cy = (start.y + tip.y) / 2;
      // Where the middle of the line is drawn.
      const bend = current.strand && current.mid ? strandBend(start, tip, current.mid, gain) : null;
      const drawn = current.rope?.middle(1 / 480)
        ?? (bend ? { x: cx + bend.x, y: cy + bend.y, vx: bend.vx, vy: bend.vy } : null)
        ?? (current.mid
          ? { x: cx + (current.mid.x - cx) * gain, y: cy + (current.mid.y - cy) * gain, vx: current.mid.bx.v * gain, vy: current.mid.by.v * gain }
          : { x: cx, y: cy, vx: 0, vy: 0 });
      // Where the middle of the edge would be drawn between the same two points: on its arc (a new edge is always directed).
      const control = getControlPoint(start.x, start.y, tip.x, tip.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const mid = new Mass(mx + (drawn.x - (cx + control.cx) / 2) / gain, my + (drawn.y - (cy + control.cy) / 2) / gain).spring(material.spring);
      mid.to(mx, my);
      mid.bx.v = drawn.vx / gain;
      mid.by.v = drawn.vy / gain;
      // (A strand was drawn solid: its edge has no dashes to close.)
      const dashes = new Body(current.strand ? 0 : 1, 0.002).spring({ response: material.spring.response, damping: 1, bounce: 0 });
      dashes.target = 0;
      const rim = calculateAccurateCoords(a.x, a.y, b.x, b.y);
      const end = new Mass(tip.x - rim.tempX, tip.y - rim.tempY).spring(material.spring);
      end.to(0, 0);
      end.bx.v = tip.bx.v;
      end.by.v = tip.by.v;
      edges.set(drawnKey(connected.from, connected.to), {
        a: connected.from,
        b: connected.to,
        mid,
        drawn: true,
        fresh: { draft: dashes, end, settled: false },
      });
    }
    if (current.strand && live) {
      // The strand stays over the edge it became, on the node it caught, and thins away into it.
      current.strand.join.target = 1;
      current.strand.fill = new Body(1, 0.002).spring({ response: 0.16, damping: 1, bounce: 0 });
      current.strand.fill.target = 0;
      current.strand.edge = connected;
    } else {
      draft = null;
    }
  } else if (!live) {
    draft = null;
  } else {
    current.cancelling = true;
    current.snap = null;
    current.slack.target = 0;
    // A strand is pulled back in quickly, as if by its own surface tension, and its drop lets go of any node.
    current.tip.spring({ response: current.strand ? 0.15 : 0.2, damping: 1, bounce: 0 });
    if (current.strand) current.strand.join.target = 0;
  }
  wake(motion);
}

/* ---------- nodes arriving and leaving ---------- */

const num = (style: CSSStyleDeclaration, name: string, fallback: number) => {
  const value = parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
};

/** How a theme brings a node in: the scale it starts from and the spring that takes it to full size. */
function arrivalOf(el: Element): { from: number; response: number; damping: number } {
  const style = getComputedStyle(el);
  const intensity = intensityOf(style);
  return {
    from: num(style, "--phys-arrive-from", 0.9),
    response: num(style, "--phys-arrive-response", 0.2),
    damping: Math.max(0.2, Math.min(1, 1 - (1 - num(style, "--phys-arrive-damping", 1)) * intensity)),
  };
}

/**
 * The entrance of a new node in the current theme, as a spring for `motion`:
 * laid down softly, dropped in with a knock, or simply drawn. Null when physics
 * is off, and the caller keeps its plain entrance.
 */
export function nodeArrival(): { from: number; stiffness: number; damping: number } | null {
  if (typeof document === "undefined" || !simulated(document.body)) return null;
  const { from, response, damping } = arrivalOf(document.documentElement);
  const omega = (2 * Math.PI) / response;
  return { from, stiffness: omega * omega, damping: 2 * damping * omega };
}

/** The standard renderer says which element the graph is on (null when it unmounts). */
export function setGraphSurface(el: Element | null): void {
  surface = el;
}

/** More than this many nodes going at once (clearing a big graph) just go. */
const MAX_GHOSTS = 40;

// Nodes that are deleted linger as ghosts, and the edges they held recoil into
// the nodes that are left. Only a plain deletion counts: every node that is
// still there is the very same object, so undo, redo and generating a new
// graph (which replace the nodes) pass straight through.
useGraphStore.subscribe((state, previous) => {
  if (state.data === previous.data || !simulated(surface)) return;
  const now = state.data.nodes;
  const before = previous.data.nodes;
  if (now.length >= before.length) return;
  const were = new Set(before);
  if (!now.every((node) => were.has(node))) return;
  const stay = new Set(now.map((node) => node.id));
  const gone = before.filter((node) => !stay.has(node.id));
  if (gone.length === 0 || gone.length > MAX_GHOSTS) return;

  const arrive = arrivalOf(surface);
  const material = edgeOf(surface);
  for (const node of gone) {
    const life = new Body(1, 0.002).spring({ response: arrive.response * 1.4, damping: 1, bounce: 0 });
    life.target = 0;
    ghosts.push({ node, life, from: arrive.from });
  }

  const at = new Map(before.map((node) => [node.id, node]));
  const seen = new Set<string>();
  previous.data.edges.forEach((list, from) => {
    for (const edge of list) {
      const fromGone = !stay.has(from);
      if (fromGone === !stay.has(edge.to)) continue; // both ends stay, or both go
      const key = edge.type === "directed" ? `${from}>${edge.to}` : pairKey(from, edge.to);
      if (seen.has(key)) continue;
      seen.add(key);
      const a = at.get(from);
      const b = at.get(edge.to);
      if (!a || !b) continue;
      const kept = fromGone ? b : a;
      const lost = fromGone ? a : b;
      // The line as it was drawn: straight, or the directed edge's curve.
      const control = edge.type === "directed"
        ? getControlPoint(edge.x1, edge.y1, edge.x2, edge.y2)
        : { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      const along = (t: number): Point => {
        const u = fromGone ? 1 - t : t; // t runs from the node that stays to the one that left
        return {
          x: (1 - u) * (1 - u) * a.x + 2 * u * (1 - u) * control.cx + u * u * b.x,
          y: (1 - u) * (1 - u) * a.y + 2 * u * (1 - u) * control.cy + u * u * b.y,
        };
      };
      const start = { x: kept.x, y: kept.y };
      const tip = new Mass(lost.x, lost.y).spring({ response: 0.3, damping: 1, bounce: 0 });
      const span = Math.hypot(lost.x - kept.x, lost.y - kept.y) || 1;
      let rope: Rope | null = null;
      let mid: Mass | null = null;
      let slack = 0;
      if (material.model === "thread") {
        rope = new Rope(start, tip);
        slack = Math.max(0, rope.lay(along) / span - 1);
      } else {
        // The middle starts where the line actually passed, then follows the shrinking chord.
        const middle = along(0.5);
        mid = new Mass(middle.x, middle.y).spring(material.spring);
      }
      const give = new Body(slack, 0.0005).spring({ response: 0.2, damping: 1, bounce: 0 });
      give.target = 0;
      recoils.push({ start, tip, rope, mid, slack: give, material: { ...material, intensity: Math.max(1, material.intensity) } });
    }
  });
  wake(motion);
});

/* ---------- what the renderers read ---------- */

/** How far the middle of the edge from `a` to `b` is from where it will settle, or null when it is at rest. */
export function bowOf(a: number, b: number): EdgeBow | null {
  return bows.get(drawnKey(a, b)) ?? bows.get(pairKey(a, b)) ?? null;
}

export function useEdgeBow(a: number, b: number): EdgeBow | null {
  return useSyncExternalStore(subscribe, () => bowOf(a, b));
}

/** Deleted nodes and the edges they held, while they are on their way out. */
export function useLeaving(): Leaving | null {
  return useSyncExternalStore(subscribe, () => leaving);
}

export function useDraftShape(): DraftShape | null {
  return useSyncExternalStore(subscribe, () => draftShape);
}

/** Changes every simulated frame; a canvas render loop depends on it to redraw while things move. */
export function useMotionFrame(): number {
  return useSyncExternalStore(subscribe, () => frame);
}

/** Called on every simulated frame, after the store has the frame's positions and the bows are published. */
export function subscribeMotion(listener: () => void): () => void {
  return subscribe(listener);
}

/** The dashes of the line being drawn: a dash and the gap after it. */
export const DRAFT_DASH = [8, 4] as const;

/**
 * The dashes of an edge that was just drawn. Each dash grows into the gap after it until they
 * meet, so the dashes stay where the draft had them. Null once the stroke is solid.
 */
export function dashOf(bow: EdgeBow | null | undefined): [number, number] | null {
  const gap = DRAFT_DASH[1] * (bow?.draft ?? 0);
  return gap > 0.05 ? [DRAFT_DASH[0] + DRAFT_DASH[1] - gap, gap] : null;
}

/** SVG path data for the line being drawn. */
export function draftPath({ kind, points: p }: DraftShape): string {
  if (kind === "line") return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`;
  if (kind === "quad") return `M${p[0]} ${p[1]}Q${p[2]} ${p[3]} ${p[4]} ${p[5]}`;
  let d = `M${p[0]} ${p[1]}`;
  const last = p.length - 2;
  for (let i = 2; i < last; i += 2) d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return `${d}L${p[last]} ${p[last + 1]}`;
}

/**
 * SVG path data for the body of a strand (`shape.strand`), to fill: from just inside its node's rim,
 * where it flares into the node as a liquid wets what it touches, narrowing along the line to its
 * neck, then swelling into the drop at its end; once its drop has caught a node it flares into that
 * one too.
 */
export function strandPath({ points: p, strand }: DraftShape): string {
  if (!strand || p.length < 6) return "";
  const { rim, width, neck, drop, join } = strand;
  const [x0, y0, cx, cy, x1, y1] = p;
  const r = Math.max(0, drop);
  const dropPath = r > 0.05 ? `M${x1 - r} ${y1}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z` : "";
  const length = Math.hypot(x1 - x0, y1 - y0);
  const from = rim * 0.85;
  const run = length - from;
  if (run < 1 || width < 0.05) return dropPath;
  const t0 = from / length;
  const left: number[] = [];
  const right: number[] = [];
  // Distances along it to outline at: evenly along the body, closer together where it leaves its node and around the drop.
  const at: number[] = [];
  for (let i = 0; i <= 16; i++) at.push((run * i) / 16);
  for (let i = 1; i < 8; i++) at.push(Math.min(run, (rim - from) + i * 2.5));
  for (let i = 1; i < 12; i++) at.push(Math.max(0, run - i * r * 0.5));
  at.sort((a, b) => a - b);
  let last = -1;
  for (const along of at) {
    if (along - last < 0.3) continue;
    last = along;
    const s = along / run;
    const t = t0 + (1 - t0) * s;
    const u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    let tx = 2 * u * (cx - x0) + 2 * t * (x1 - cx);
    let ty = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const toTip = run - along;
    const pastRim = Math.max(0, along - (rim - from));
    // A cone from its node to its neck, a meniscus where it leaves the node, another where its drop has run into a node.
    let w = neck + (width - neck) * Math.pow(1 - s, 1.1);
    w += width * 0.7 * Math.exp(-pastRim / 8);
    w += join * width * 1.1 * Math.exp(-toTip / 7);
    // Into the drop without a corner: the larger of the two, smoothly.
    const bulb = r > 0.05 ? 2 * r * Math.exp(-Math.pow(toTip / (1.7 * r), 2)) : 0;
    w = Math.pow(w ** 4 + bulb ** 4, 0.25);
    const h = w / 2;
    left.push(x - ty * h, y + tx * h);
    right.push(x + ty * h, y - tx * h);
  }
  let d = `M${left[0].toFixed(2)} ${left[1].toFixed(2)}`;
  for (let i = 2; i < left.length; i += 2) d += `L${left[i].toFixed(2)} ${left[i + 1].toFixed(2)}`;
  for (let i = right.length - 2; i >= 0; i -= 2) d += `L${right[i].toFixed(2)} ${right[i + 1].toFixed(2)}`;
  return `${d}Z${dropPath}`;
}

/** Trace the line being drawn onto a canvas path. Returns its end point and the direction it arrives from. */
export function traceDraft(ctx: CanvasRenderingContext2D, { kind, points: p }: DraftShape): { x: number; y: number; angle: number } {
  const last = p.length - 2;
  ctx.moveTo(p[0], p[1]);
  if (kind === "line") ctx.lineTo(p[2], p[3]);
  else if (kind === "quad") ctx.quadraticCurveTo(p[2], p[3], p[4], p[5]);
  else {
    for (let i = 2; i < last; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    ctx.lineTo(p[last], p[last + 1]);
  }
  return { x: p[last], y: p[last + 1], angle: Math.atan2(p[last + 1] - p[last - 1], p[last] - p[last - 2]) };
}

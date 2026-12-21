import { NODE, NODE_GRADIENT } from "../../../constants/graph";
import { NODE_GLASS, glossArc } from "../../../constants/ui";
import { useNodeGlass, type NodeGlass } from "@/theme";

/** Each node state's hue, as its rim has it: the glass bead's body brightens toward the rim in it. */
const GLASS_HUES = {
  default: "var(--color-node-stroke)",
  visited: "var(--color-tint-visited)",
  path: "var(--color-tint-path)",
  start: "var(--color-tint-start)",
  end: "var(--color-tint-end)",
  cycle: "var(--color-tint-cycle)",
} as const;

/**
 * A theme's glass nodes (`nodeGlass`): the hue toward the rim (one per state), the shade toward the
 * bottom, the sliver of light and the glow round a selected node, all in each shape's own box, so one
 * gradient serves every node. A node wears its state's bead as one fill (`nodeBead-<state>`: the
 * three layers in a pattern), one shape over its body rather than three. The sliver and the glow's
 * stops are worked out for a node of the usual radius.
 */
function GlassDefs({ glass }: { glass: NodeGlass }) {
  const haloR = NODE.RADIUS + glass.halo;
  // The sliver in the bead's own box (0–1 across the node).
  const unit = 1 / (2 * NODE.RADIUS);
  const arc = glossArc(NODE.RADIUS, NODE.RADIUS, NODE.RADIUS, glass.gloss);
  return (
    <>
      {Object.entries(GLASS_HUES).map(([state, hue]) => (
        <radialGradient key={state} id={`nodeGlassRim-${state}`} cx="50%" cy="50%" r="50%">
          <stop offset={NODE_GLASS.RIM_FROM} style={{ stopColor: hue, stopOpacity: 0 }} />
          <stop offset="1" style={{ stopColor: hue, stopOpacity: glass.rim }} />
        </radialGradient>
      ))}
      <linearGradient id="nodeGlassShade" x1="0" y1="0" x2="0" y2="1">
        <stop offset={NODE_GLASS.SHADE_FROM} stopColor="#000" stopOpacity={0} />
        <stop offset="1" stopColor="#000" stopOpacity={glass.shade} />
      </linearGradient>
      <linearGradient id="nodeGlassGloss" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff" stopOpacity={0} />
        <stop offset="0.5" stopColor="#fff" stopOpacity={glass.gloss} />
        <stop offset="1" stopColor="#fff" stopOpacity={0} />
      </linearGradient>
      {Object.keys(GLASS_HUES).map((state) => (
        <pattern key={state} id={`nodeBead-${state}`} width="1" height="1" patternContentUnits="objectBoundingBox">
          {glass.rim > 0 && <circle cx="0.5" cy="0.5" r="0.5" fill={`url(#nodeGlassRim-${state})`} />}
          {glass.shade > 0 && <circle cx="0.5" cy="0.5" r="0.5" fill="url(#nodeGlassShade)" />}
          {glass.gloss > 0 && arc.radius > 0 && (
            <path
              d={`M ${arc.x0 * unit} ${arc.y * unit} A ${arc.radius * unit} ${arc.radius * unit} 0 0 1 ${arc.x1 * unit} ${arc.y * unit}`}
              fill="none"
              stroke="url(#nodeGlassGloss)"
              strokeWidth={arc.width * unit}
              strokeLinecap="round"
            />
          )}
        </pattern>
      ))}
      {glass.halo > 0 && (
        <radialGradient id="nodeHalo" cx="50%" cy="50%" r="50%">
          {NODE_GLASS.HALO_STOPS.map(([at, share]) => (
            <stop
              key={at}
              offset={(NODE.RADIUS + at * glass.halo) / haloR}
              style={{ stopColor: glass.haloColor, stopOpacity: glass.haloOpacity * share }}
            />
          ))}
        </radialGradient>
      )}
    </>
  );
}

/**
 * Node-related SVG definitions (crosshatch pattern, sphere mask, gradients)
 */
export const NodeDefs = () => {
  const glass = useNodeGlass();
  return (
  <>
    {glass && <GlassDefs glass={glass} />}
    {/* Crosshatch pattern for node shading; a theme sets its strength (0 = plain nodes) */}
    <pattern id="crosshatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="3" stroke="var(--color-text)" strokeWidth="0.8" style={{ opacity: 'var(--node-hatch-opacity)' }} />
    </pattern>

    {/* Radial gradient for sphere mask - white=visible, black=hidden */}
    {/* Offset to top-left (35%) for lighting effect */}
    <radialGradient id="sphereMaskGradient" cx="35%" cy="35%" r="60%">
      <stop offset="0%" stopColor="black" />
      <stop offset="40%" stopColor="#444" />
      <stop offset="100%" stopColor="white" />
    </radialGradient>

    {/* Mask using objectBoundingBox so it scales to each element */}
    <mask id="sphereMask" maskContentUnits="objectBoundingBox">
      <circle cx="0.5" cy="0.5" r="0.5" fill="url(#sphereMaskGradient)" />
    </mask>

    {/* Node gradients for different states */}
    <linearGradient id={NODE_GRADIENT.DEFAULT} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style={{ stopColor: 'var(--gradient-default-start)' }} />
      <stop offset="50%" style={{ stopColor: 'var(--gradient-default-mid)' }} />
      <stop offset="100%" style={{ stopColor: 'var(--gradient-default-end)' }} />
    </linearGradient>

    <linearGradient id={NODE_GRADIENT.VISITED} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style={{ stopColor: 'var(--gradient-visited-start)' }} />
      <stop offset="50%" style={{ stopColor: 'var(--gradient-visited-mid)' }} />
      <stop offset="100%" style={{ stopColor: 'var(--gradient-visited-end)' }} />
    </linearGradient>

    <linearGradient id={NODE_GRADIENT.PATH} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style={{ stopColor: 'var(--gradient-path-start)' }} />
      <stop offset="50%" style={{ stopColor: 'var(--gradient-path-mid)' }} />
      <stop offset="100%" style={{ stopColor: 'var(--gradient-path-end)' }} />
    </linearGradient>

    <linearGradient id={NODE_GRADIENT.START} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style={{ stopColor: 'var(--gradient-start-start)' }} />
      <stop offset="50%" style={{ stopColor: 'var(--gradient-start-mid)' }} />
      <stop offset="100%" style={{ stopColor: 'var(--gradient-start-end)' }} />
    </linearGradient>

    <linearGradient id={NODE_GRADIENT.END} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style={{ stopColor: 'var(--gradient-end-start)' }} />
      <stop offset="50%" style={{ stopColor: 'var(--gradient-end-mid)' }} />
      <stop offset="100%" style={{ stopColor: 'var(--gradient-end-end)' }} />
    </linearGradient>
  </>
  );
};

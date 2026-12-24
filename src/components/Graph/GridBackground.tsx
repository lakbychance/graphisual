import { useSyncExternalStore } from "react";
import { useGridLook, type RGBA } from "@/theme/grid";
import { DOT_RINGS, DOT_TILE, GRID_MAJOR, dotInks, dotRadius, dotRings, svgLineMiddle } from "../GraphCanvas/renderers/gridRenderer";

/** A colour as SVG fill attributes. (Plain fills, and few shapes: a pattern's content is drawn again on every frame of a pan.) */
const fillOf = ([r, g, b, a]: RGBA) => ({ fill: `rgb(${r}, ${g}, ${b})`, fillOpacity: a });
/** The tile's minor or major dots as soft dots of radius `r` in `ink`: one shape a ring (`DOT_RINGS`), as the canvas paints them. */
const Dots = ({ major, r, ink }: { major: boolean; r: number; ink: RGBA }) =>
  ink[3] > 0 &&
  dotRings(ink).map((ring, i) => {
    const rr = r * DOT_RINGS[i];
    const d = DOT_TILE.filter((t) => t[2] === major)
      .map(([x, y]) => `M${x - rr} ${y}a${rr} ${rr} 0 1 0 ${2 * rr} 0a${rr} ${rr} 0 1 0 ${-2 * rr} 0`)
      .join("");
    return <path key={i} d={d} {...fillOf(ring)} />;
  });

/**
 * Infinite grid background that pans/zooms with the canvas: the ruled lines, and the dots at
 * their crossings, each where the theme gives them a colour (`useGridLook`). The dots are one
 * pattern: a major cell, centred on its major crossing (`DOT_TILE`, as the canvas paints it), each
 * dot moved onto the lines as they are drawn (`svgLineMiddle`; inside the tile, so the tile stays
 * on the screen's pixels as the lines' tiles do and the dots stay crisp).
 */
export const GridBackground = ({ zoom }: { zoom: number }) => {
  const look = useGridLook();
  const px = usePixelRatio();
  const r = dotRadius(zoom, px);
  const onLine = svgLineMiddle(zoom * px);
  const [minor, major] = dotInks(zoom, look.dotMinor, look.dotMajor);
  return (
    <>
      {look.lines && (
        <>
          <rect x="-10000" y="-10000" width="20000" height="20000" fill="url(#gridMinor)" pointerEvents="none" />
          <rect x="-10000" y="-10000" width="20000" height="20000" fill="url(#gridMajor)" pointerEvents="none" />
        </>
      )}
      {look.dots && (
        <>
          <defs>
            <pattern id="gridDots" x={-GRID_MAJOR / 2} y={-GRID_MAJOR / 2} width={GRID_MAJOR} height={GRID_MAJOR} patternUnits="userSpaceOnUse">
              <g transform={`translate(${onLine} ${onLine})`}>
                <Dots major={false} r={r} ink={minor} />
                <Dots major r={r} ink={major} />
              </g>
            </pattern>
          </defs>
          <rect x="-10000" y="-10000" width="20000" height="20000" fill="url(#gridDots)" pointerEvents="none" />
        </>
      )}
    </>
  );
};

/** The screen's pixels per CSS px, followed as it changes (the window moved to another screen, the page zoomed). */
function watchPixelRatio(changed: () => void) {
  let query: MediaQueryList | null = null;
  const listen = () => {
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener("change", onChange, { once: true });
  };
  const onChange = () => {
    changed();
    listen();
  };
  listen();
  return () => query?.removeEventListener("change", onChange);
}
const usePixelRatio = () => useSyncExternalStore(watchPixelRatio, () => window.devicePixelRatio || 1, () => 1);

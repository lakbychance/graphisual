/**
 * The graph's looks on trial in Liquid, chosen by link: `?look=subtle|medium|bold` puts
 * `data-graph-look` on <html> while Liquid is on the page, for the visit, and the theme's tokens
 * for that look (the `[data-graph-look]` blocks after Liquid's in `tokens.css`) draw the nodes as
 * glass beads and selection and focus as a soft glow. Without the link, or in any other theme,
 * nothing is put on the page and nothing changes.
 */
import { THEME } from "@/theme/constants";
import { invalidateCSSVarCache } from "@/theme/css-variables";

const LOOKS = ["subtle", "medium", "bold"] as const;
type Look = (typeof LOOKS)[number];
const ATTRIBUTE = "data-graph-look";

/** The look the link asks for, or null. */
function askedLook(): Look | null {
  try {
    const look = new URLSearchParams(window.location.search).get("look");
    return (LOOKS as readonly string[]).includes(look ?? "") ? (look as Look) : null;
  } catch {
    return null;
  }
}

let watching = false;
/**
 * The page opens (`board`: it shows the board): with a look asked for, it is put on the page while
 * Liquid is, and taken off when another theme is. The device's display settings (Increase Contrast,
 * Reduce Transparency) turn the look off in the tokens; a change of them is read again here, so the
 * canvas drawings follow it as the page's own styles do.
 */
export function watchGraphLook(board: boolean) {
  const look = board && !watching ? askedLook() : null;
  if (!look) return;
  watching = true;
  const html = document.documentElement;
  const sync = () => {
    const on = html.getAttribute("data-theme") === THEME.LIQUID;
    if (on === html.hasAttribute(ATTRIBUTE)) return;
    if (on) html.setAttribute(ATTRIBUTE, look);
    else html.removeAttribute(ATTRIBUTE);
    invalidateCSSVarCache();
  };
  sync();
  new MutationObserver(sync).observe(html, { attributes: true, attributeFilter: ["data-theme"] });
  for (const query of ["(prefers-contrast: more)", "(prefers-reduced-transparency: reduce)"]) {
    window.matchMedia(query).addEventListener("change", () => html.hasAttribute(ATTRIBUTE) && invalidateCSSVarCache());
  }
}

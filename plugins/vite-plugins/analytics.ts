import type { Plugin } from "vite";

/**
 * The Google Analytics (gtag.js) snippet, for the app page and the prerendered pages alike.
 *
 * - Added only to Vercel production builds (`analyticsOn` in vite.config.ts), so the dev server,
 *   local builds and preview deployments carry no analytics at all.
 * - The page view carries the address as the page opened: the app tidies a shared link's address
 *   to `/` once it has read it (`useAlgorithmFromUrl`), which can be before gtag.js has loaded.
 * - gtag.js itself loads after the page has (when the browser is idle, at most 2 s later), so it
 *   never competes with the page's own scripts; commands queue in `dataLayer` until then.
 */
export function analyticsHtml(gaTrackingId: string): string {
  return `<script>
      (function () {
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { dataLayer.push(arguments); };
        gtag("js", new Date());
        gtag("config", "${gaTrackingId}", { page_location: location.href });

        function loadGtag() {
          var s = document.createElement("script");
          s.async = true;
          s.src = "https://www.googletagmanager.com/gtag/js?id=${gaTrackingId}";
          document.head.appendChild(s);
        }
        function whenIdle() {
          if ("requestIdleCallback" in window) requestIdleCallback(loadGtag, { timeout: 2000 });
          else setTimeout(loadGtag, 1);
        }
        if (document.readyState === "complete") whenIdle();
        else addEventListener("load", whenIdle);
      })();
    </script>`;
}

/** Adds the analytics snippet to the top of the app page (`index.html`). */
export function analyticsPlugin(options: { gaTrackingId: string }): Plugin {
  return {
    name: "vite-analytics",
    transformIndexHtml(html) {
      return html.replace("<head>", `<head>\n    ${analyticsHtml(options.gaTrackingId)}`);
    },
  };
}

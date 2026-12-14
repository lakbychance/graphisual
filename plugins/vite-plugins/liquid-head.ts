import type { Plugin } from "vite";

/**
 * The Liquid theme shows all at once (see `src/theme/liquidEntry.ts`): this puts a small script
 * and one style rule at the top of the app page, for builds that have the theme (dev server and
 * previews; see `labs` in vite.config.ts). A production build's page has neither.
 *
 * When the page opens with Liquid saved, before anything else is fetched:
 * - Liquid draws only with WebGPU (`src/theme/liquidSupport.ts`): on a page that cannot have it (not
 *   secure, no WebGPU, no workers or canvases for them), or a device known not to draw it (the answer
 *   kept under `gpuName`), the script does nothing more, and the app shows the default theme;
 * - the curtain goes on <html> (`data-glass-wait`), and with it the theme (`data-theme`) on a device
 *   known to draw Liquid, so the page is Liquid's plain background from its first paint until the
 *   glass has drawn and takes the curtain down (never the light default, nor the board without its
 *   glass). Not known yet: the curtain shows the default theme's background, until the glass's
 *   worker has said (the app then shows Liquid behind it, or the default theme);
 * - the glass chunk and its stylesheet start to download beside the app's own files, and the
 *   worker that draws the glass is started (the kit's lane takes it over: `EARLY` in
 *   `components/liquid-glass/lane/lane.ts`), so that the glass waits neither a second round trip
 *   nor its shaders once the app has started. (A build only: the dev server has no such files.)
 * Any other theme: the script reads one stored value and does nothing.
 */
/**
 * Addresses that serve this page, or one made from it, without the board: the landing pages and the
 * design surfaces (see App.tsx). Every other address that serves it shows the app ("/",
 * "/index.html", and whatever a host sends back to it).
 */
const NOT_THE_APP = String.raw`/^\/(algorithms?(\/|$)|rework-lab|liquid-lab|theme-playground)/`;

export function liquidHeadPlugin(options: { storeName: string; theme: string; gpuName: string }): Plugin {
  return {
    name: "liquid-head",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const scripts: string[] = [];
        const styles: string[] = [];
        let worker = "";
        const entry = Object.values(ctx.bundle ?? {}).find(
          (file) => file.type === "chunk" && file.moduleIds.some((id) => /\/src\/liquid\/index\.tsx$/.test(id)),
        );
        if (entry?.type === "chunk") {
          // (Not what the page itself already asks for.)
          scripts.push(...[entry.fileName, ...entry.imports].filter((name) => !html.includes(name)));
          styles.push(...Array.from(entry.viteMetadata?.importedCss ?? []));
          worker = Object.keys(ctx.bundle ?? {}).find((name) => /(^|\/)glass\.worker-[^/]+\.js$/.test(name)) ?? "";
        }
        const files = JSON.stringify({ scripts, styles, worker });
        const script = `<script>
      (function () {
        try {
          var saved = JSON.parse(localStorage.getItem(${JSON.stringify(options.storeName)}) || "null");
          if (!saved || !saved.state || saved.state.theme !== ${JSON.stringify(options.theme)} || ${NOT_THE_APP}.test(location.pathname)) return;
          var known = localStorage.getItem(${JSON.stringify(options.gpuName)});
          if (known === "0" || !window.isSecureContext || !navigator.gpu || !window.Worker || !window.OffscreenCanvas) return;
          var html = document.documentElement;
          if (known === "1") html.setAttribute("data-theme", ${JSON.stringify(options.theme)});
          html.setAttribute("data-glass-wait", "");
          var files = ${files};
          // (The worker first: where connections are few, it must not wait behind the larger files.)
          if (files.worker) {
            var worker = (window.__glassWorker = new Worker("/" + files.worker, { type: "module" }));
            worker.onerror = function () { worker.failed = true; };
            worker.postMessage({ t: "init", debug: false });
          }
          var add = function (rel, href, as) {
            var link = document.createElement("link");
            link.rel = rel;
            link.href = "/" + href;
            if (as) link.as = as;
            link.crossOrigin = "";
            document.head.appendChild(link);
          };
          files.scripts.forEach(function (href) { add("modulepreload", href); });
          files.styles.forEach(function (href) { add("preload", href, "style"); });
        } catch (e) {}
      })();
    </script>
    <style>html[data-glass-wait]::before{content:"";position:fixed;inset:0;z-index:2147483647;background:var(--glass-wait-paper,var(--color-paper))}</style>`;
        // (After the page's encoding, which must stay within its first 1024 bytes.)
        const charset = /<meta\s+charset[^>]*>/i.exec(html);
        return charset
          ? html.replace(charset[0], `${charset[0]}\n    ${script}`)
          : html.replace("<head>", `<head>\n    ${script}`);
      },
    },
  };
}

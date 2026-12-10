import { z } from "zod";

/**
 * The sitemap, built from the pages' own declared dates: each prerendered page's `meta.dateModified`
 * and the app page's JSON-LD `dateModified` in `index.html`. No git history is read, so the dates are
 * the same on any build machine. `scripts/check-page-dates.mjs` keeps the page dates honest.
 */
export type SitemapEntry = { loc: string; lastmod: string };

const appPageSchema = z.object({
  loc: z.url(),
  lastmod: z.iso.date(),
});

/** The app page's entry, read from its built HTML: the canonical URL and the JSON-LD `dateModified`. */
export function appPageEntry(html: string): SitemapEntry {
  const loc = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  const lastmod = jsonLd ? (JSON.parse(jsonLd) as { dateModified?: unknown }).dateModified : undefined;
  const result = appPageSchema.safeParse({ loc, lastmod });
  if (!result.success) {
    throw new Error(`[sitemap] index.html needs a canonical link and a JSON-LD "dateModified" (YYYY-MM-DD) for the sitemap.`);
  }
  return result.data;
}

export function sitemapXml(entries: SitemapEntry[]): string {
  const urls = entries
    .map((e) => `  <url>\n    <loc>${escapeXml(e.loc)}</loc>\n    <lastmod>${e.lastmod}</lastmod>\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

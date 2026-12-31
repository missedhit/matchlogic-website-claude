// /sitemap.xml, built from the pages themselves.
// A page is listed unless it sets robots "noindex". Static pages may export
// `meta.lastModified`; articles and case studies carry `lastModified` in their content file.
import type { APIRoute } from 'astro';
import { site } from '../config/site';
import { getCaseStudies, getResources } from '../lib/content';

type PageModule = { meta?: { robots?: string; lastModified?: string } };

const pages = import.meta.glob<PageModule>('./**/*.astro', { eager: true });

export const GET: APIRoute = async () => {
  const entries: { path: string; lastmod?: string | null }[] = [];

  for (const [file, mod] of Object.entries(pages)) {
    if (file.includes('[') || file === './404.astro') continue;
    if (/noindex/i.test(mod.meta?.robots ?? '')) continue;
    const path = file.replace(/^\./, '').replace(/\.astro$/, '').replace(/\/index$/, '');
    entries.push({ path, lastmod: mod.meta?.lastModified });
  }

  const resources = await getResources();
  const caseStudies = await getCaseStudies();
  const newest = (dates: (string | null | undefined)[]) => dates.filter(Boolean).sort().pop() ?? null;

  entries.push({ path: '/blog', lastmod: newest(resources.map((r) => r.lastModified)) });
  for (const cs of caseStudies) entries.push({ path: `/case-studies/${cs.slug}`, lastmod: cs.lastModified });
  for (const r of resources) entries.push({ path: `/resources/${r.slug}`, lastmod: r.lastModified });

  entries.sort((a, b) => a.path.localeCompare(b.path));

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries
      .map(({ path, lastmod }) => `  <url>\n    <loc>${site.url}${path}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}  </url>\n`)
      .join('') +
    '</urlset>\n';

  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};

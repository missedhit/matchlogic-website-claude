// Joins each collection entry with its HTML copy.
import { getCollection } from 'astro:content';

const resourceBodies = import.meta.glob<string>('../content/resources/*.html', { query: '?raw', import: 'default', eager: true });
const caseBodies = import.meta.glob<string>('../content/case-studies/*.html', { query: '?raw', import: 'default', eager: true });

const html = (files: Record<string, string>, name: string) => {
  const hit = Object.entries(files).find(([file]) => file.endsWith(`/${name}.html`));
  if (!hit) throw new Error(`Missing content file ${name}.html`);
  return hit[1];
};

/** Articles in /blog listing order. */
export async function getResources() {
  const entries = await getCollection('resources');
  return entries
    .map((e) => ({ slug: e.id, ...e.data, body: html(resourceBodies, e.id) }))
    .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
}

/** Case studies in /case-studies listing order. */
export async function getCaseStudies() {
  const entries = await getCollection('caseStudies');
  return entries
    .map((e) => ({ slug: e.id, ...e.data, aside: html(caseBodies, `${e.id}.aside`), body: html(caseBodies, e.id) }))
    .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
}

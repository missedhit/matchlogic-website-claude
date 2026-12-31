// Content collections. Each entry is a JSON file; long-form copy sits next to it as HTML
// (see src/lib/content.ts).
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const seo = z.object({
  title: z.string(),
  description: z.string().optional(),
  ogTitle: z.string().optional(),
  ogDescription: z.string().optional(),
  ogImage: z.string().optional(),
  ogType: z.string().optional(),
  twitterTitle: z.string().optional(),
  twitterDescription: z.string().optional(),
  twitterImage: z.string().optional(),
  twitterCard: z.string().optional(),
  robots: z.string().optional(),
  bodyClass: z.string().optional(),
});
/** attributes of an <img>, written out as-is */
const image = z.record(z.string(), z.string());

const resources = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/resources' }),
  schema: z.object({
    /** headline shown at the top of the article */
    title: z.string(),
    seo,
    heroImage: image.nullable(),
    /** how the article appears on /blog; null keeps it out of the listing */
    card: z.object({ title: z.string(), summary: z.string(), image }).nullable(),
    /** position in the /blog listing, 1 = first */
    order: z.number(),
    lastModified: z.string().nullable(),
    jsonLd: z.array(z.unknown()).default([]),
  }),
});

const caseStudies = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/case-studies' }),
  schema: z.object({
    /** customer name */
    name: z.string(),
    title: z.string(),
    intro: z.string(),
    stats: z.array(z.object({ value: z.string(), label: z.string() })).length(4),
    seo,
    /** how the story appears on /case-studies */
    card: z.object({ heading: z.string(), description: z.string(), image, order: z.number().optional() }).nullable(),
    order: z.number(),
    lastModified: z.string().nullable(),
    jsonLd: z.array(z.unknown()).default([]),
  }),
});

export const collections = { resources, caseStudies };

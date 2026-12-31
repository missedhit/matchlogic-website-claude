# MatchLogic website

The matchlogic.io marketing site, rebuilt from Webflow as code. [Astro](https://astro.build) turns the pages in `src/` into plain HTML, CSS and a small script; the result is hosted on Cloudflare Pages. There is no CMS and no database: an article is a file in this repository.

- 104 pages: 37 hand-laid pages, 54 articles, 6 case studies, the blog index (6 pages) and the 404 page
- Same URLs, same markup and same look as the Webflow site (checked page by page, see [Checks](#checks-before-a-release))
- A small set of design improvements on top, behind one switch (see [docs/improvements.md](docs/improvements.md))

## Commands

Needs Node 22.23.4 or newer (the version is pinned in `.node-version`).

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

`npm run dev` serves the site at `http://localhost:4321` with live reload. `npm run build` writes the finished site to `dist/`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local development server. Third-party tags are off here. |
| `npm run build` | Production build into `dist/`. |
| `PUBLIC_TRACKING=off npm run build` | Build without analytics, chat and cookie scripts (use this for test builds). |
| `PUBLIC_ENHANCE=off npm run build` | Build the pages exactly as they were on Webflow, without the design improvements. |
| `node tools/serve.mjs` | Serve `dist/` the way Cloudflare Pages does (clean URLs, redirects, 404 page), with working forms and a local lead inbox. |
| `npm run test:functions` | Tests for the forms function and the lead inbox. |
| `npm run check:links` | Check every internal link, image and stylesheet reference in `dist/`. |
| `npm run visual:diff` | Screenshot two hosts and report the pixel difference (see the header of `tools/visual-diff.mjs`). |
| `npm run optimize:svg` | Recompress photos embedded in SVG artwork after adding new artwork. |

## Where things are

```
src/
  pages/            one file per URL; [slug].astro files build the articles and case studies
  content/
    resources/      articles: <slug>.json (title, description, dates, images) + <slug>.html (body)
    case-studies/   case studies: <slug>.json + <slug>.aside.html + <slug>.html
  components/       Nav, Footer, the tag loaders, home page pieces
  layouts/Base.astro  <head>, meta tags, structured data, nav and footer around every page
  config/site.ts    site URL, every third-party id, feature switches
  styles/           site.css (ported from Webflow), behaviour.css (replaces Webflow's script), enhance.css (improvements)
  scripts/          site.js (menus, tabs, slider, FAQ, forms), enhance.js (improvements)
public/
  assets/           images and artwork, served as /assets/...
  fonts/            self-hosted fonts
  _redirects        redirects (Cloudflare Pages format)
  _headers          cache and security headers
  robots.txt, llms.txt
functions/
  api/forms.ts      receives every form: saves the lead, sends the notification email
  leads/            the private lead inbox at /leads
server/             code the functions share: lead store, mail, sign-in
migrations/         the database tables
workers/mailer/     the small Worker that sends email (deployed separately)
tools/              checks and one-off helpers
docs/               hosting, lead inbox, connections, improvements
CLAUDE.md           standing instructions for anyone (or any AI) working here
```

## Changing content

- **Edit an article:** change `src/content/resources/<slug>.html` (body) or `<slug>.json` (title, description, date, hero image).
- **Add an article:** add a new `<slug>.json` and `<slug>.html` pair next to the others. It appears at `/resources/<slug>`, on the blog index and in the sitemap after the next build. Put its images in `public/assets/`.
- **Add a case study:** same idea in `src/content/case-studies/`.
- **Edit a page:** each page is `src/pages/<path>.astro`. The page body is the markup Webflow produced, so class names match `src/styles/site.css`.
- **Navigation and footer:** `src/components/Nav.astro` and `src/components/Footer.astro`, used by every page.
- **Redirects:** one line per redirect in `public/_redirects`.
- **Sitemap:** generated at build time from the pages themselves. A page with `noindex` in its `robots` meta is left out.

## Third-party tags and forms

Every analytics, chat and cookie script is listed with its id in `src/config/site.ts`; set `enabled` to `false` to stop loading one. The full inventory, including the subdomains and embeds that do not live in this repository, is in [docs/connections.md](docs/connections.md).

The trial, demo, contact and newsletter forms post to `/api/forms` (`functions/api/forms.ts`). Each submission is saved in a Cloudflare D1 database, emailed to the people in `LEADS_NOTIFY_TO`, and listed in a private inbox at `/leads`. There is no outside form tool or CRM. See [docs/leads.md](docs/leads.md).

## Checks before a release

```bash
PUBLIC_TRACKING=off npm run build
```

```bash
npm run check:links
```

```bash
npm run test:functions
```

```bash
node tools/serve.mjs
```

Then look at the pages you changed at phone and desktop width. To compare two versions of the site pixel by pixel:

```bash
npm i --no-save playwright pixelmatch pngjs
```

```bash
npx playwright install chromium
```

```bash
node tools/visual-diff.mjs --a https://matchlogic.io --b http://localhost:4321 /pricing /about-us
```

Run the visual diff from a normal network connection. Some proxies rewrite `%2B` in image addresses, Webflow's CDN then refuses those images, and the report shows differences that are not real.

## Deploying

The Cloudflare Pages project `matchlogic` builds this repository on every push: `npm run build`, output directory `dist`. The prototype is at `https://matchlogic.pages.dev`. What is set up and the steps for switching the domain are in [docs/deploy-cloudflare.md](docs/deploy-cloudflare.md).

## Known limits

- `npm audit` reports 5 advisories, all in `svgo` and its parsers, which Astro uses while building. They concern crafted input to the build tool. Nothing from those packages is shipped to visitors, and the only fix npm offers is a downgrade of Astro, so they are left until Astro updates the dependency.
- The design improvements were checked in Chromium only. Safari and Firefox need a look on a real device before launch.
- Pages keep the class names Webflow generated (`div-block-84`, `text-block-77`). They are not pretty, but they are what makes the rebuild provably identical to the original.

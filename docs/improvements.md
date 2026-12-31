# What changed against the Webflow site

The rebuild has two layers.

1. **The baseline** is the Webflow site as it was, URL for URL. Built with `PUBLIC_ENHANCE=off`, all 104 pages have the same DOM as the live pages, and screenshots of 100 pages at 1440px and 390px match the live site (97 of 100 pixel-identical in height and content; the other three are the broken articles repaired below).
2. **The improvements** sit on top, each in its own commit, all behind the one `PUBLIC_ENHANCE` switch. They are on by default.

To compare the two yourself:

```bash
PUBLIC_ENHANCE=off PUBLIC_TRACKING=off npm run build && node tools/serve.mjs
```

```bash
PUBLIC_TRACKING=off npm run build && node tools/serve.mjs
```

## Improvements made

### 1. Testimonials on the home page

![Testimonials before and after, desktop](img/testimonials-desktop.jpg)

What was wrong with the slider:

- A 340px tall card held two lines of text, the rest was empty.
- The arrows were placed with fixed pixel offsets, far from the card. At 1024px wide the "next" arrow sat outside the screen.
- Nothing showed how many quotes there were.
- On phones the figure (1.8M, 40%, 34%), the most persuasive part of each quote, was hidden.

What it is now: the same three quotes, word for word, as a deck of cards. The next cards show behind the current one, the figure is set large with its own light, and the arrows, a counter and a link to the case studies sit directly under the card. Arrow keys and swipe work, and without JavaScript the quotes are simply listed.

![Testimonials before and after, phone](img/testimonials-mobile.jpg)

Files: `src/components/home/Testimonials.astro`, the first block of `src/styles/enhance.css`, `initTestimonials` in `src/scripts/enhance.js`. The original markup is kept in `TestimonialsBaseline.astro`.

### 2. Depth in the hero artwork

![Hero before and after](img/hero-desktop.jpg)

The hero drawing was one flat image. It is now the same drawing cut, shape for shape, into four layers: the duplicate records, the processing steps, the finished record and its badge. The records sit further back, the finished record comes forward, each layer has its own shadow, and the layers drift slowly and follow the pointer and the scroll at different speeds. The space the artwork takes is unchanged at every screen size.

Motion is switched off for visitors whose system asks for reduced motion. The strength of the effect is set by a few numbers at the top of each `.hv-*` rule in `enhance.css` (tilt in degrees, shift in pixels) if you want it calmer or stronger.

Files: `src/components/home/HeroVisual.astro`, `tools/split-hero.mjs`, `public/assets/hero/`.

### 3. Product cards lifted off the page

![Cards on desktop](img/cards-desktop.jpg)

The three cards under "Configured by AI. Controlled by You." have a soft layered shadow and rise slightly on hover; the product screens inside them float above the card.

On phones the first card kept its 450px desktop height while the results table shrank to 78px wide. It now sizes to its content and the table uses the full width:

![First card on a phone, before and after](img/cards-mobile.jpg)

### 4. Lighter artwork

72 illustrations carried their photos as uncompressed PNG inside the SVG file. Re-encoding those photos (the vector parts are untouched) took the artwork from 58.9 MB to 9.3 MB with no visible change: the largest difference in any file is 0.09% of its pixels.

| Page, scrolled to the end | Before | After |
| --- | --- | --- |
| Home | 5.2 MB | 2.3 MB |
| Case studies | 8.3 MB | 1.5 MB |
| Features, data matching | 8.0 MB | 2.8 MB |
| Solutions, customer deduplication | 4.8 MB | 1.3 MB |

This one is not behind the switch, because it changes file size only.

### 5. Small things

- **Article titles are a real `h1`.** None of the 54 articles had one; the title was a paragraph styled large. It looks identical, search engines and screen readers now see a heading.
- **Fields marked with an asterisk are required**, as their labels say, and so is every email field. On Webflow no field was required, so an empty form could be sent.
- **The demo form is native.** `/get-demo` embedded a Fillout form in a frame 140% as wide as its column. It is now a form of the site itself, styled like the trial form, with the same five fields and the same choices. This one is not behind the switch: Fillout is gone for good.
- **Leads have a home.** Submissions are saved, emailed and listed in a private inbox at `/leads` instead of living in Webflow and Fillout. See [leads.md](leads.md).

## Repairs to things that were broken on the live site

These are in the baseline, because reproducing a defect was never the goal.

| Where | What was wrong | Now |
| --- | --- | --- |
| `/resources/entity-resolution-guide` | An unclosed tag swallowed the rest of the article into one paragraph | Structure repaired, the lost part of the page is back |
| `/resources/mcp-servers-data-quality` | The FAQ data at the end was cut off mid-way and broke the page below it | Repaired |
| `/resources/connect-llm-data-quality-platform` | A table is cut off: its last row has no fourth cell | Markup repaired. The missing cell was **not** invented; someone who knows the content should fill it in |
| Four article links | Pointed at addresses that returned 404 | Redirected to the right articles |
| `llms.txt` | 16 of its addresses returned 404 | Corrected to the real addresses |
| Structured data on 6 pages | Logo, contact and breadcrumb addresses that did not exist, and a site search that does not exist | Point at real pages, search entry removed |
| A contact link | `mailto:mailto:...` | Fixed |
| Mobile menu | Could not scroll when taller than the screen | Scrolls |
| Google Tag Manager | Container loaded twice per page | Loaded once |

## Needs your decision

Nothing here was changed. Each is a judgement about your business, not about code.

1. **The seven `/features/*` pages are marked `noindex`** and are missing from the sitemap, so Google is told not to list them. That is kept exactly as on Webflow. If it is intentional (for example they are ad landing pages), fine. If it is a leftover from when they were drafts, it is the largest search problem on the site and takes one line per page to fix.
2. **The testimonials do not look like they belong to real customers.** "Michael Chen, VP Data Governance" appears with two different quotes on different pages and with two different company names ("Global Logistics Inc." and "Global Logistics Company"), next to what looks like a stock portrait on `/free-trial`. None of the three quoted companies is among your six published case studies. I could not verify them either way and kept the wording untouched. If they are placeholders, replace them before launch: invented testimonials are a legal risk in the US (the FTC's 2024 rule on reviews and testimonials) and a credibility risk everywhere. The redesigned deck would carry real quotes from the Camber, Acuity or Schnucks stories without any change to the design.
3. **A second cookie script (Flowstar, 476 KB)** loads on every page and shows nothing, because its configuration has no active widget. Enzuzo is the banner visitors see. Recommendation: switch it off in `src/config/site.ts` (`cookieBanner2`). Kept on for now so that behaviour is identical.
4. **The FAQ on 13 pages does not open and close.** On those pages (the six `/get-matchlogic/*` landing pages, `/get-demo`, `/trial-thank-you`, `/platform/matchsense`, `/platform/pricing-page`, `/matchlogic-mcp-server`, two feature pages) every answer is always open and the plus icon does nothing. Kept as it is. Making them work like the FAQ on the home page is a small change, but it makes those pages much shorter, which you may not want on landing pages.
5. **`/camber-health` duplicates `/case-studies/camber-health`.** Two addresses with the same story compete with each other in search. Recommendation: redirect the first to the second.
6. **A spelling mistake inside artwork:** "Outlier Detetction" in the first tab illustration on the home page. The text is drawn as shapes, so it has to be corrected in the design file.
7. **Agrandir licence** for self-hosting, and **who should receive lead emails**: see deploy-cloudflare.md and leads.md.

## Suggested next, not done

- **Carry the depth treatment to the other pages.** It is on the home page only, so that you can judge the direction before it spreads. The same layer technique fits the platform and feature page heroes.
- **Tie the home testimonials to the case studies**: a row of three real results under the deck (89% fewer duplicate patient records at Camber, $2.6M marketing waste cut at Ancira, $3.4M pricing leakage found at JA Frate), each linking to its story.
- **Responsive images.** Photos are served at one size to every screen. Generating two or three widths per image would cut phone data use further.
- **`llms.txt` coverage.** Its addresses are fixed, but it still lists only part of the site.
- **Host the four Unsplash portraits** on `/platform/pricing-page` locally instead of loading them from Unsplash.

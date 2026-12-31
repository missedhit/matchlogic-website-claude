# Hosting on Cloudflare

The site builds to a folder of static files (`dist/`) plus two small functions (`functions/`): one receives the forms, one is the lead inbox. Cloudflare Pages builds and serves all of it from this GitHub repository.

Cloudflare now steers new projects towards Workers, and Pages still works. Pages was the plan, so that is what is set up. If you ever want to move, Cloudflare has a [Pages to Workers guide](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/).

## What is set up

| Thing | Value |
| --- | --- |
| Cloudflare Pages project | `matchlogic` |
| Address | `https://matchlogic.pages.dev` (the prototype; not indexed by search engines) |
| Source | GitHub `missedhit/matchlogic-website-claude` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | from `.node-version` (22.24.0; Astro needs 22.23.4 or newer) |
| Production branch | `claude/great-gates-tmm8ew` for now, see below |
| Lead database | D1 `matchlogic-leads`, bound as `LEADS_DB` |
| Mailer | Worker `matchlogic-mailer`, bound as `MAILER` |
| Sender address | `leads@notify.matchlogic.io` |

**Pushes do not deploy by themselves yet.** The repository is public, so Cloudflare can read it, but its GitHub app has not been given access to this repository and therefore never hears about a push. Until that is done, each deployment is started by hand (Pages project, Deployments, Create deployment, or through the API). To fix it once: on GitHub, open Settings, Applications, Cloudflare Workers and Pages, Configure, and add this repository. After that every push to the production branch redeploys `matchlogic.pages.dev`, and every other branch and pull request gets its own preview address (`<branch>.matchlogic.pages.dev`).

The same access is required if the repository is ever made private; without it the builds would stop being able to read the code.

**The production branch is the working branch for now**, because `main` does not contain the site until the pull request is merged. After merging, change the project's production branch to `main` (Settings, Builds, Branch control).

## Settings on the project

Under Settings, Variables and secrets, separately for **Production** and **Preview**.

| Name | Now | What it does |
| --- | --- | --- |
| `LEADS_NOTIFY_TO` | two addresses | Who is emailed about a new lead and may sign in to `/leads`. Comma separated. See [leads.md](leads.md). |
| `LEADS_ADMINS` | not set | Optional. If set, only these addresses may sign in to `/leads`. |
| `PUBLIC_TRACKING` | `off` | `off` builds without analytics, chat and cookie scripts. **Remove it from Production when the real domain goes live**, keep it on Preview. |
| `PUBLIC_ENHANCE` | not set | `off` builds the pages exactly as they were on Webflow. |
| `PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | not set | Optional. Both together switch on Cloudflare Turnstile for the forms. |
| `FORMS_WEBHOOK_URL`, `FORMS_WEBHOOK_SECRET` | not set | Optional. Also POSTs every lead as JSON to an address of your choice. |

Names starting with `PUBLIC_` are read while building, so a change needs a new deployment. The others are read by the functions when they run.

## Checking a deployment

- [ ] Home, pricing, one feature page, one article, one case study, the blog index and page 2 of it
- [ ] The menus on desktop and the menu on a phone
- [ ] Send the demo form and the footer form with a test address; the lead appears at `/leads` and the email arrives
- [ ] `/resources` redirects to `/blog`, and a made-up address shows the 404 page
- [ ] `/sitemap.xml`, `/robots.txt` and `/llms.txt` open
- [ ] The design improvements on the home page in Safari and Firefox (they were checked in Chromium only)

## Before the domain is switched

- [ ] **Recipients.** Confirm who should get lead emails, and that each address has been verified (see leads.md).
- [ ] **Redirects.** `public/_redirects` holds the 7 redirects the Webflow site answered with, found by probing 143 likely addresses, plus 15 new ones for addresses that returned 404. Webflow's own list (Site settings, Publishing, 301 redirects) could not be read from outside. Export it and add anything that is missing.
- [ ] **Font licence.** Agrandir is a paid typeface. On Webflow it was served from Webflow's CDN; here the same files are served from `/fonts/`. Confirm the licence covers self-hosting.
- [ ] **Decide the open questions** in [improvements.md](improvements.md#needs-your-decision), above all the `noindex` on the seven feature pages.
- [ ] **Merge the pull request** and set the production branch to `main`.

## Switching the domain

The domain's DNS is already managed in this Cloudflare account, so the switch is small and quick to undo. Today:

```
A      matchlogic.io       198.202.211.1      (Webflow)
CNAME  www.matchlogic.io   cdn.webflow.com    (Webflow)
```

1. In the Pages project, add the custom domains `matchlogic.io` and `www.matchlogic.io`. Cloudflare replaces the two records above with ones pointing at the project.
2. Remove `PUBLIC_TRACKING` from the Production settings and redeploy, so analytics run on the real site.
3. Add a redirect from `www.matchlogic.io` to `https://matchlogic.io` (a Redirect Rule, status 301, keep the path), as on the old site.
4. Leave the Webflow site published. To go back, remove the two custom domains and restore the two records above.

Nothing else in the DNS changes. In particular the mail records (Google MX, SPF, DKIM, SendGrid) and the subdomains `help`, `download`, `profiler`, `app.dev` and `api.dev` stay exactly as they are.

For `http` to `https`, check that "Always Use HTTPS" is on for the domain (SSL/TLS, Edge Certificates). Cloudflare Pages already sends an address with a trailing slash to the one without, and addresses are case sensitive, as before.

## After the switch

- [ ] `https://matchlogic.io/` loads from Cloudflare, `https://www.matchlogic.io/pricing` redirects to `https://matchlogic.io/pricing`
- [ ] Send each form once more on the real domain and see the lead in `/leads`
- [ ] `help.matchlogic.io` and `download.matchlogic.io` still open, and email still arrives
- [ ] In Google Search Console, resubmit `https://matchlogic.io/sitemap.xml`
- [ ] In Google Tag Manager's preview, confirm the tags fire. The Webflow site loaded the GTM container twice; this build loads it once, so counts that were doubled before will drop. That is a correction, not a loss of traffic.
- [ ] If a Google Ads conversion was tied to the old demo form, point it at the `form_submit` event the site now sends (see connections.md)
- [ ] Watch the 404s for two weeks and add a line to `public/_redirects` for any old address that still gets visits
- [ ] After two to four quiet weeks, cancel the Webflow site plan

## Running it locally

```bash
npm run build
```

```bash
node tools/serve.mjs
```

serves the built site with working forms and a local lead inbox (see leads.md).

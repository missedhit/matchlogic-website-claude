# Deploying to Cloudflare Pages

The site builds to a folder of static files (`dist/`) plus one small function for the forms (`functions/api/forms.ts`). Cloudflare Pages picks both up without extra configuration.

Cloudflare now steers new projects towards Workers, and Pages still works. This guide uses Pages because that was the plan. If you later want to move, Cloudflare has a [Pages to Workers guide](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/); the only part of this repository that would change is the forms function.

## 1. Create the project

In the Cloudflare dashboard, create a Pages project connected to this GitHub repository.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | Astro (or none) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | leave empty |

Astro needs Node 22.23.4 or newer. The repository pins it in `.node-version`. If the first build fails with a message about the Node version, add the variable `NODE_VERSION` = `22.24.0` and build again.

Every branch and pull request gets its own preview address (`<branch>.<project>.pages.dev`).

## 2. Variables

Set these under the project's settings, separately for **Production** and **Preview**.

| Name | Kind | Production | Preview | What it does |
| --- | --- | --- | --- | --- |
| `FORMS_WEBHOOK_URL` | secret | required | a test address, or leave empty | Where form submissions are sent, as a JSON POST. |
| `FORMS_WEBHOOK_SECRET` | secret | optional | optional | Sent as `Authorization: Bearer ...` so the receiver can check the sender. |
| `PUBLIC_TURNSTILE_SITE_KEY` | plain | optional | optional | Turns on Cloudflare Turnstile on the forms. |
| `TURNSTILE_SECRET_KEY` | secret | with the site key | with the site key | The matching secret. Set both or neither. |
| `PUBLIC_TRACKING` | plain | leave unset | `off` | `off` builds without analytics, chat and cookie scripts, so previews do not pollute the numbers. |
| `PUBLIC_ENHANCE` | plain | leave unset | leave unset | `off` builds the pages exactly as they were on Webflow. |

Names starting with `PUBLIC_` are read while building, so a change needs a new deployment. The others are read by the forms function when it runs.

### Where do form submissions go?

This is the one decision the migration cannot make for you. On Webflow, submissions landed in Webflow's own inbox. Here they are forwarded to whatever address you put in `FORMS_WEBHOOK_URL`, in this shape:

```json
{
  "form": "free trail",
  "page": "https://matchlogic.io/free-trial",
  "email": "jane@company.com",
  "fields": { "first_name": "Jane", "last_name": "Smith", "work_email": "jane@company.com", "company_name": "Acme Corp" },
  "submittedAt": "2026-12-31T12:00:00.000Z"
}
```

The form names are `free trail` (the trial and contact forms, spelled as on Webflow) and `Footer Form` (the newsletter field in the footer, whose single field is called `name` and holds the email address).

Any service that accepts a JSON webhook works: a Zoho Flow, Zapier or Make webhook that creates the lead in your CRM, or a Slack or email relay. While the variable is empty the forms show their error message instead of pretending to succeed.

## 3. Check the preview

Before touching the domain, open the `pages.dev` address and check:

- [ ] Home, pricing, one feature page, one article, one case study, the blog index and page 2 of it
- [ ] The menus on desktop and the menu on a phone
- [ ] Submit the trial form and the footer form with a test address and confirm the lead arrives where you expect
- [ ] `/resources` redirects to `/blog`, and a made-up address shows the 404 page
- [ ] `/sitemap.xml`, `/robots.txt` and `/llms.txt` open
- [ ] The design improvements on the home page in Safari and Firefox (they were checked in Chromium only)

## 4. Before the switch

- [ ] **Forms destination set and tested** in Production (step 2).
- [ ] **Redirects.** `public/_redirects` holds the 7 redirects the Webflow site answered with, found by probing 143 likely addresses, plus 15 new ones for addresses that returned 404. Webflow's own list (Site settings, Publishing, 301 redirects) could not be read from outside. Export it and add anything that is missing.
- [ ] **Font licence.** Agrandir is a paid typeface. On Webflow it was served from Webflow's CDN; here the same files are served from `/fonts/`. Confirm the licence covers self-hosting.
- [ ] **DNS inventory.** List every record of matchlogic.io before changing anything: the mail records (MX, SPF, DKIM, DMARC), and the subdomains `help.matchlogic.io` and `download.matchlogic.io`, which the site links to and which are not part of this repository.
- [ ] **Decide the open questions** in [improvements.md](improvements.md#needs-your-decision), above all the `noindex` on the seven feature pages.

## 5. The switch

1. In the Pages project, add the custom domains `matchlogic.io` and `www.matchlogic.io`.
2. The root domain can only be attached if the domain's DNS is managed by Cloudflare. If it is not yet, add the domain to Cloudflare first, let it import the existing records, compare them against your inventory from step 4, and only then change the nameservers at the registrar. A record missing here is how email stops working during a migration.
3. Add a redirect from `www.matchlogic.io` to `https://matchlogic.io` (a Redirect Rule, status 301, keep the path), as on the old site.
4. Leave the Webflow site published and untouched. If something is wrong, pointing the DNS records back restores it.

Cloudflare Pages already does the rest the old site did: an address with a trailing slash goes to the one without, and addresses are case sensitive. For `http` to `https`, check that "Always Use HTTPS" is on for the domain (SSL/TLS, Edge Certificates).

## 6. After the switch

- [ ] `https://matchlogic.io/` loads from Cloudflare, `https://www.matchlogic.io/pricing` redirects to `https://matchlogic.io/pricing`
- [ ] Submit each form once more on the real domain
- [ ] `help.matchlogic.io` and `download.matchlogic.io` still open, and email still arrives
- [ ] In Google Search Console, resubmit `https://matchlogic.io/sitemap.xml`
- [ ] In Google Tag Manager's preview, confirm the tags fire. The Webflow site loaded the GTM container twice; this build loads it once, so counts that were doubled before will drop. That is a correction, not a loss of traffic.
- [ ] Watch the 404s for two weeks and add a line to `public/_redirects` for any old address that still gets visits
- [ ] After two to four quiet weeks, cancel the Webflow site plan

## Working on the forms function locally

`npm run dev` does not run the function. To try it together with the built site:

```bash
npm run build
```

```bash
npx wrangler pages dev dist
```

Put test values in a file called `.dev.vars` (it is ignored by git):

```
FORMS_WEBHOOK_URL=https://example.com/your-test-webhook
```

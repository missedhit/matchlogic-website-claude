# Working on this repository

## Standing instructions from the owner

- **Always reply in English**, whatever language the request is written in (the owner often writes in Hindi or Urdu). This applies to chat replies, commit messages, docs and code comments.
- **Zoho is out of scope.** This site has nothing to do with Zoho. Do not read from, write to or suggest Zoho for anything here, even if a Zoho connector is attached to the session.
- **Webflow is the past.** The site was migrated off Webflow. Do not touch the Webflow account or connector. The live Webflow site stays as it is until the domain is switched.
- **No third-party form or CRM tools.** The Fillout demo form and the tool it fed were removed on purpose. Leads are handled inside Cloudflare: see `docs/leads.md`.
- Set things up without asking where it is safe and reversible. Ask before anything that changes what visitors of matchlogic.io see or how its email is delivered (DNS for the apex, `www`, MX, SPF).

## What this is

The matchlogic.io marketing site as a static Astro build, hosted on Cloudflare Pages (project `matchlogic`, prototype at https://matchlogic.pages.dev). See `README.md` for commands and layout, `docs/deploy-cloudflare.md` for hosting, `docs/leads.md` for the lead inbox, `docs/connections.md` for every outside service, `docs/improvements.md` for what differs from the Webflow original.

## Rules of the codebase

- Page bodies are the markup Webflow produced; class names like `div-block-84` must stay, they are what `src/styles/site.css` targets.
- Design changes on top of the original go in `src/styles/enhance.css` and `src/scripts/enhance.js`, behind the `PUBLIC_ENHANCE` switch. A build with `PUBLIC_ENHANCE=off` must stay identical to the original pages.
- Never invent customer quotes, names or figures. Use only what is already on the site.
- Before pushing: `PUBLIC_TRACKING=off npm run build`, `npm run check:links` and `npm run test:functions`.
- The production branch of the Pages project is `claude/great-gates-tmm8ew` until the pull request is merged; then it must be changed to `main` on the project.
- A push does not deploy by itself yet: Cloudflare's GitHub app has no access to this repository, so no push event reaches it. After pushing, start a deployment for the branch through the Cloudflare API (`POST /accounts/{account}/pages/projects/matchlogic/deployments` with the form field `branch`) and check that it succeeded. Once the owner gives the app access, pushes deploy on their own.
- Test builds use `PUBLIC_TRACKING=off` so analytics are not polluted.

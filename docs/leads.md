# The lead inbox

Every form on the site (free trial, demo request, contact, newsletter) ends up in one place that lives entirely in the site's own Cloudflare account. There is no outside form tool or CRM.

## What happens to a submission

1. The page posts it to `/api/forms`.
2. It is checked: it must come from the site itself, be of a sane size and contain an email address.
3. It is **saved** in a Cloudflare D1 database. Only when that has worked does the visitor see the thank-you.
4. An **email** goes to each address in `LEADS_NOTIFY_TO`. Replying to that email answers the lead directly.
5. It shows up at **`/leads`**, the inbox.

If the email cannot be sent, the lead is still saved and still visible in the inbox.

## Using the inbox

Open `https://<the site>/leads`, enter your email address and press **Email me a link**. A sign-in link arrives within a few seconds (check spam the first time). Open it, press **Sign in**, and that browser stays signed in for 30 days. There is no password.

Who may sign in: the addresses in `LEADS_NOTIFY_TO` (or in `LEADS_ADMINS`, if that is set). Anyone else gets the same "check your inbox" answer and no email.

In the inbox you can:

- switch between **New**, **Done**, **All** and **Spam**
- search by name, email or company
- mark a lead as done, reopen it, add a note, or delete it for good
- download everything as a CSV file

## Spam

A submission is filed under **Spam**, saved but not emailed, when it

- was sent without the page's script (a plain robot post),
- arrived less than a second after the page opened, or
- had the hidden trap field filled in.

Nothing is thrown away, so a real person wrongly caught can be found under Spam and moved back with **Not spam**. One address can send at most ten forms in ten minutes.

If spam becomes a nuisance, Cloudflare Turnstile can be switched on with two settings (`PUBLIC_TURNSTILE_SITE_KEY` at build time and `TURNSTILE_SECRET_KEY` on the project). It is off now, as it was on the old site.

## Changing who gets the emails

On the free Cloudflare plan the mailer can only send to addresses that have been verified in the account (Cloudflare dashboard, Email, Destination addresses). To add someone:

1. Add their address there. Cloudflare emails them a link to confirm.
2. Once confirmed, add the address to `LEADS_NOTIFY_TO` on the Pages project (Settings, Variables and secrets, for both Production and Preview) and redeploy.

An address in the list that is not verified yet is simply skipped; the others still get their email.

## Where things are

| Piece | Where | Name |
| --- | --- | --- |
| Database | Cloudflare D1 | `matchlogic-leads` |
| Tables | `migrations/0001_leads.sql` | `leads`, `signin_links`, `sessions`, `throttle` |
| Forms function | `functions/api/forms.ts` | route `/api/forms` |
| Inbox | `functions/leads/` | route `/leads` |
| Shared code | `server/` | store, mail, sign-in |
| Mailer | `workers/mailer/index.js` | Worker `matchlogic-mailer`, no public address |
| Sender address | Cloudflare Email Sending | `leads@notify.matchlogic.io` |

The Pages project reaches the database through the binding `LEADS_DB` and the mailer through the service binding `MAILER`.

### The sender address and DNS

Notifications are sent from the subdomain `notify.matchlogic.io`, set up only for this. It added six DNS records, all under that subdomain:

```
MX   cf-bounce.notify.matchlogic.io              route1/2/3.mx.cloudflare.net
TXT  cf-bounce.notify.matchlogic.io              v=spf1 include:_spf.mx.cloudflare.net ~all
TXT  cf-bounce._domainkey.notify.matchlogic.io   (DKIM key)
TXT  _dmarc.notify.matchlogic.io                 v=DMARC1; p=reject;
```

The records that carry the company's real email (the Google MX records, SPF and DMARC on `matchlogic.io` itself) were not touched.

### The mailer Worker

Pages functions cannot hold an email-sending binding, so sending is done by a small Worker that only the site can call. It is not built by the Pages build. It changes rarely; to update it, upload `workers/mailer/index.js` as the Worker `matchlogic-mailer` with these bindings:

- `EMAIL`: send email, allowed sender `leads@notify.matchlogic.io`
- `FROM_EMAIL` = `leads@notify.matchlogic.io`, `FROM_NAME` = `MatchLogic website`

and keep its `workers.dev` address switched off.

## Privacy

The inbox holds names, email addresses, phone numbers and company names of people who filled in a form. It is reachable only after sign-in, is never cached, and asks search engines not to index it. A lead can be deleted for good from the inbox, which is what a deletion request under GDPR or similar needs. Besides the fields the visitor typed, the country Cloudflare saw the request come from is stored with the lead. The IP address is not stored with the lead; it is kept on its own for at most a day, only to enforce the limit of ten forms in ten minutes.

## Trying it on your own machine

```bash
npm run build
```

```bash
node tools/serve.mjs
```

Forms and `/leads` work at `http://localhost:4321`. Leads go to `.local/leads.sqlite`, and every email, including the sign-in link, is printed in the terminal instead of being sent. The address that may sign in locally is `you@example.com` (set `LEADS_NOTIFY_TO` to change it).

```bash
npm run test:functions
```

runs the automated tests for the forms function and the inbox.

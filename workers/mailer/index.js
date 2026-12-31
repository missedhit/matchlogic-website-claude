// matchlogic-mailer: sends the website's emails (new lead notifications and sign-in links).
//
// It has no public address. The website's functions reach it through a service binding
// called MAILER, and it can only send from the address in FROM_EMAIL.
// On Cloudflare's free plan it can only deliver to the account's verified destination
// addresses, which is exactly what is wanted here.
//
// Deployed with the Cloudflare API, not by the Pages build. See docs/leads.md.
export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response(null, { status: 404 });

    let mail;
    try {
      mail = await request.json();
    } catch {
      return Response.json({ ok: false, error: 'bad_request' }, { status: 400 });
    }
    if (!mail || typeof mail.to !== 'string' || typeof mail.subject !== 'string' || typeof mail.text !== 'string') {
      return Response.json({ ok: false, error: 'bad_request' }, { status: 400 });
    }

    try {
      const result = await env.EMAIL.send({
        from: { email: env.FROM_EMAIL, name: env.FROM_NAME || 'MatchLogic website' },
        to: mail.to,
        subject: mail.subject.slice(0, 200),
        text: mail.text,
        ...(typeof mail.html === 'string' ? { html: mail.html } : {}),
        ...(typeof mail.replyTo === 'string' && mail.replyTo ? { replyTo: mail.replyTo } : {}),
      });
      return Response.json({ ok: true, id: result?.messageId ?? null });
    } catch (error) {
      console.error('send failed', error?.code, error?.message);
      return Response.json({ ok: false, code: error?.code ?? null, error: String(error?.message ?? error).slice(0, 300) }, { status: 502 });
    }
  },
};

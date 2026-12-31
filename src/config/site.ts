// Site-wide settings. Every third-party tag the site loads is listed here so it
// can be changed or switched off in one place.

export const site = {
  name: 'MatchLogic',
  url: 'https://matchlogic.io',
  locale: 'en',
};

/**
 * Third-party tags load in production builds. They stay off in `npm run dev`, and in any build made with
 * PUBLIC_TRACKING=off (set that on the Cloudflare Pages *Preview* environment so preview deployments
 * do not send hits to the production analytics, ads and chat accounts).
 */
/**
 * Design improvements made on top of the Webflow original (testimonials, artwork depth).
 * Build with PUBLIC_ENHANCE=off to get the page exactly as it was, for comparison.
 */
export const enhancements = import.meta.env.PUBLIC_ENHANCE !== "off";

const on = !import.meta.env.DEV && import.meta.env.PUBLIC_TRACKING !== 'off';

/** Set an id to '' (or enabled to false) to stop loading that integration. */
export const integrations = {
  /** Google Tag Manager container */
  gtm: { enabled: on, id: 'GTM-MN9FFTLS' },
  /** Google Ads conversion tag (gtag.js) */
  googleAds: { enabled: on, id: 'AW-18127863275' },
  /** Microsoft Clarity session analytics */
  clarity: { enabled: on, id: 'y7i1hfmyry' },
  /** Contentsquare (formerly Hotjar) tag */
  contentsquare: { enabled: on, src: 'https://t.contentsquare.net/uxa/bb818be464257.js' },
  /** Leadfeeder / Dealfront visitor identification */
  leadfeeder: { enabled: on, id: 'YEgkB8lbRJw4ep3Z' },
  /** Help Scout Beacon chat and help widget */
  helpScout: { enabled: on, id: '310963fb-43f2-48cb-b2ff-5916be619cec' },
  /** Enzuzo cookie consent banner */
  enzuzo: { enabled: on, src: 'https://app.enzuzo.com/scripts/cookiebar/d645bf98-480a-11f1-b28a-1f8e114e0be9' },
  /** Second cookie banner that the Webflow site also loaded (bestfreecdn "cookie-4087") */
  cookieBanner2: {
    enabled: on,
    src: 'https://cookie.bestfreecdn.com/storage/js/cookie-4087.js?ver=4&storeCreatedAt=2026-05-04-20-37',
  },
};

/** Lead forms post here. See functions/api/forms.ts */
export const forms = {
  endpoint: '/api/forms',
  /** Cloudflare Turnstile site key (public). Empty disables the widget. */
  turnstileSiteKey: import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ?? '',
};

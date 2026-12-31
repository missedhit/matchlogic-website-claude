import { defineConfig } from 'astro/config';

// Static site for Cloudflare Pages.
// build.format "file" emits /about-us.html, which Pages serves at /about-us and
// redirects /about-us/ to it. That matches the URL shape the site always had.
export default defineConfig({
  site: 'https://matchlogic.io',
  output: 'static',
  trailingSlash: 'never',
  compressHTML: false,
  build: {
    format: 'file',
    assets: '_build',
    inlineStylesheets: 'never',
  },
  devToolbar: { enabled: false },
});

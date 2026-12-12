// Cloudflare Workers: prerendered pages (home, features, docs) are served from the build as
// static assets; the Worker only renders the dashboard (/dashboard/*) and its API (/api/*).
// The entrypoint defaults to @astrojs/cloudflare's server.
// Every value except BOT_API_MODE is managed outside the repo (declared as secrets so a deploy
// never overwrites them). Secret values are never written here: set them in the Cloudflare dashboard (or `cf`), and in
// .dev.vars locally (see .dev.vars.example).
import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'discord-bot-website',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    assets: {
      htmlHandling: 'drop-trailing-slash',
      notFoundHandling: '404-page',
    },
    env: {
      DISCORD_CLIENT_ID: bindings.secret(),
      DISCORD_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      BOT_API_MODE: bindings.text('mock'),
      BOT_API_URL: bindings.secret(),
      CF_ACCESS_CLIENT_ID: bindings.secret(),
      CF_ACCESS_CLIENT_SECRET: bindings.secret(),
      MOCK_OWNER_IDS: bindings.secret(),
    },
  },
});

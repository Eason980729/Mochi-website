// Cloudflare Workers: prerendered pages (home, features, docs) are served from the build as
// static assets; the Worker only renders the dashboard (/dashboard/*) and its API (/api/*).
// No `entrypoint` here: the Astro adapter's build writes the Worker bundle and names its main
// module in the Build Output, and cf deploys that. `runWorkerFirst` sends the dynamic routes
// straight to the Worker, and makes cf refuse an assets-only deploy if the bundle is ever missing.
// `name` must match the Worker that Workers Builds and the site's domain are attached to.
// Runtime values are managed in the Cloudflare dashboard (or `cf`) and in .dev.vars locally.
// Astro defaults BOT_API_MODE to mock when the runtime binding is absent.
import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'mochi-website',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    assets: {
      htmlHandling: 'drop-trailing-slash',
      notFoundHandling: '404-page',
      runWorkerFirst: ['/dashboard', '/dashboard/*', '/api/*'],
    },
    env: {
      DISCORD_CLIENT_ID: bindings.secret(),
      DISCORD_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      BOT_API_MODE: bindings.secret(),
      BOT_API_URL: bindings.secret(),
      CF_ACCESS_CLIENT_ID: bindings.secret(),
      CF_ACCESS_CLIENT_SECRET: bindings.secret(),
      BOT_API_SECRET: bindings.secret(),
      MOCK_OWNER_IDS: bindings.secret(),
    },
  },
});

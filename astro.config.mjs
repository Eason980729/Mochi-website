// @ts-check
import { defineConfig, envField } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import svelte from '@astrojs/svelte';
import starlight from '@astrojs/starlight';
import tailwindcss from '@tailwindcss/vite';
import { site } from './src/data/site.ts';
import { publicationSitemap } from './src/integrations/publication-sitemap.ts';
import { publicationModuleImports } from './src/integrations/publication-module-imports.ts';

export default defineConfig({
  site: site.url,
  // Pages stay prerendered by default; only the dashboard and its API opt out (prerender = false).
  output: 'static',
  // Images are only optimized at build time (prerendered pages): no Cloudflare Images binding.
  // Static pages prerender in Node, as before: Starlight's native Markdown engine can't run in workerd.
  adapter: cloudflare({ imageService: 'compile', prerenderEnvironment: 'node' }),
  // Dashboard login uses its own signed cookie, so Astro sessions (and their KV binding) stay off.
  session: false,
  trailingSlash: 'never',
  env: {
    // All server-only and read per request (access: 'secret'), so values set on the Worker
    // take effect without a rebuild and none are baked into the bundle.
    schema: {
      DISCORD_CLIENT_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      DISCORD_CLIENT_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      /** HMAC key for the dashboard session cookie; at least 32 random characters. */
      SESSION_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      /** mock = fake data for building the dashboard; http = the real bot API. */
      BOT_API_MODE: envField.enum({ context: 'server', access: 'secret', values: ['mock', 'http'], default: 'mock' }),
      BOT_API_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      CF_ACCESS_CLIENT_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      CF_ACCESS_CLIENT_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      BOT_API_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      /** Mock mode only: comma-separated Discord user IDs treated as the bot owner. */
      MOCK_OWNER_IDS: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
  integrations: [
    // Dashboard islands only (client:only); no page is rendered by Svelte on the server.
    svelte(),
    publicationModuleImports(),
    publicationSitemap(),
    starlight({
      title: site.name,
      favicon: site.logo,
      logo: { src: `./public${site.logo}`, alt: '' },
      description: 'Mochi 功能指南、指令參考與伺服器設定說明。',
      defaultLocale: 'root',
      locales: {
        root: { label: '繁體中文', lang: 'zh-TW' },
      },
      // Tailwind base first (Starlight docs), then the heading font used by docs headings.
      customCss: ['./src/styles/global.css', '@fontsource/huninn/400.css'],
      components: {
        Footer: './src/components/SiteFooter.astro',
        ThemeProvider: './src/components/ThemeProvider.astro',
        ThemeSelect: './src/components/ThemeSelect.astro',
      },
      disable404Route: true,
      sidebar: [
        { label: '官方首頁', link: '/' },
        {
          label: '開始使用',
          collapsed: true,
          items: [
            { label: '快速入門', slug: 'docs' },
            { label: '功能總覽', slug: 'docs/features' },
          ],
        },
        {
          label: '功能指南',
          collapsed: true,
          items: [
            { label: '歡迎訊息', slug: 'docs/guides/welcome' },
            { label: '反應身分組', slug: 'docs/guides/reaction-roles' },
            { label: 'AI 聊天與記憶管理', slug: 'docs/guides/ai' },
            { label: '音樂播放器', slug: 'docs/guides/music' },
            { label: '客服單系統', slug: 'docs/guides/tickets' },
            { label: '抽獎系統', slug: 'docs/guides/giveaway' },
            { label: 'Valorant 商店', slug: 'docs/guides/valorant' },
            {
              label: '三角洲行動',
              collapsed: true,
              items: [
                { label: '每日密碼', slug: 'docs/guides/delta-password' },
                { label: '特勤處製造', slug: 'docs/guides/manufacture' },
              ],
            },
          ],
        },
        {
          label: '指令參考',
          collapsed: true,
          items: [
            { label: '指令導覽與權限', slug: 'docs/commands' },
            { label: '歡迎訊息', slug: 'docs/commands/welcome' },
            { label: '反應身分組', slug: 'docs/commands/reaction-roles' },
            { label: 'AI 聊天', slug: 'docs/commands/ai' },
            { label: '音樂播放器', slug: 'docs/commands/music' },
            { label: '客服單系統', slug: 'docs/commands/tickets' },
            { label: '抽獎系統', slug: 'docs/commands/giveaway' },
            { label: 'Valorant 商店', slug: 'docs/commands/valorant' },
            {
              label: '三角洲行動',
              collapsed: true,
              items: [
                { label: '每日密碼', slug: 'docs/commands/delta-password' },
                { label: '特勤處製造', slug: 'docs/commands/manufacture' },
              ],
            },
          ],
        },
        {
          label: '政策與條款',
          collapsed: true,
          items: [
            { label: '服務條款', slug: 'docs/terms' },
            { label: '隱私權政策', slug: 'docs/privacy' },
          ],
        },
        { label: '取得支援', link: '/support' },
      ],
    }),
  ],
  vite: { plugins: [tailwindcss()] },
});

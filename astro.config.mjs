import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://jun-su-lee.github.io',
  devToolbar: { enabled: false },
  markdown: { shikiConfig: { theme: 'github-light' } },
});

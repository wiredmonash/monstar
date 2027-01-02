import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const site = 'dist/frontend/browser';

buildSync({
  entryPoints: ['src/unit-page/render.ts'],
  outfile: 'dist/unit-page.js',
  bundle: true,
  format: 'esm',
  platform: 'node',
  define: {
    BUILT_INDEX_HTML: JSON.stringify(
      readFileSync(`${site}/index.html`, 'utf8')
    ),
  },
});

const require = createRequire(import.meta.url);
const { renderJobsPages, renderPerksPage } = require('../../dist/unit-page.js');

mkdirSync(`${site}/jobs`, { recursive: true });
for (const { path, html } of [...renderJobsPages(), renderPerksPage()]) {
  writeFileSync(`${site}${path}.html`, html);
}

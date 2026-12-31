import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

buildSync({
  entryPoints: ['src/unit-page/render.ts'],
  outfile: 'dist/unit-page.js',
  bundle: true,
  format: 'esm',
  platform: 'node',
  define: {
    BUILT_INDEX_HTML: JSON.stringify(
      readFileSync('dist/frontend/browser/index.html', 'utf8')
    ),
  },
});

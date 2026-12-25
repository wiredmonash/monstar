/**
 * Joins dist/server.js and its packages into one file for Vercel. A cold start
 * then reads one file instead of about a thousand.
 */
import { build } from 'esbuild';

await build({
  entryPoints: ['dist/server.js'],
  outfile: 'dist/bundle.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // Only the development docs page loads these
  external: ['mongoose-to-swagger', 'swagger-autogen', 'swagger-ui-express'],
  // CommonJS packages expect these three, which ES modules do not have
  define: { __filename: 'cjsFilename', __dirname: 'cjsDirname' },
  banner: {
    js: `import { createRequire as makeRequire } from 'node:module';
const require = makeRequire(import.meta.url);
const cjsFilename = import.meta.filename;
const cjsDirname = import.meta.dirname;`,
  },
  logLevel: 'warning',
});

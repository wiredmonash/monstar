/**
 * Joins dist/server.js and its packages into a few files for Vercel. A cold
 * start then reads those instead of about a thousand.
 */
import { build } from 'esbuild';

await build({
  entryPoints: ['dist/server.js'],
  outdir: 'dist/bundle',
  bundle: true,
  splitting: true,
  keepNames: true, // Mongoose checks class names when it words its errors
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

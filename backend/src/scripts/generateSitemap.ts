import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import dotenv from 'dotenv';
import mongoose from 'mongoose';

import { buildUnitSitemaps } from './unitSitemaps';

const backendRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);

dotenv.config({
  path: path.join(backendRoot, '.env'),
  quiet: true,
});

const OUTPUT_DIR = path.join(backendRoot, '..', 'frontend', 'public');

/**
 * Writes the unit sitemaps into the frontend's public folder. If anything goes
 * wrong, the files that are there stay. sitemap-static.xml and
 * sitemap-index.xml are kept by hand.
 *
 * Commit only what it writes from the production database, as sync-units.yml
 * does: a local one has made-up reviews and the date it was seeded.
 */
async function generateSitemaps() {
  try {
    await mongoose.connect(process.env.MONGODB_CONN_STRING as string);
    const sitemaps = await buildUnitSitemaps();

    for (const [file, xml] of Object.entries(sitemaps)) {
      fs.writeFileSync(path.join(OUTPUT_DIR, file), xml);
    }
    console.log('Unit sitemaps generated successfully');
  } catch (error) {
    console.error('Error generating sitemap:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

void generateSitemaps();

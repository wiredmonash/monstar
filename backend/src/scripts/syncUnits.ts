/* --------- Load env + register @ aliases (must run before any import) ------ */
import '../bootstrap';

/* ----------------------------- Module imports ----------------------------- */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import mongoose from 'mongoose';

import UnitSyncService from '@domains/academics/units/unitSync.service';

/**
 * Brings the units collection of the MONGODB_CONN_STRING database in line with
 * a handbook scrape. UnitSyncService.sync says what that changes and what it
 * never touches.
 *
 * Reports what it would do and stops there. Pass --write to apply it.
 *
 * Usage: npm run sync:units [-- --write] [-- path/to/processed_units.json]
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const FILE =
  args.find((arg) => !arg.startsWith('--')) ??
  path.join(__dirname, '../docs/sample-data/processed_units.json');

async function sync() {
  const scraped = JSON.parse(fs.readFileSync(FILE, 'utf-8'));

  await mongoose.connect(process.env.MONGODB_CONN_STRING ?? '');
  const { name, host } = mongoose.connection;
  console.log(
    `[Sync] ${WRITE ? 'Writing to' : 'Dry run against'} "${name}" on ${host}`
  );

  console.log('[Sync]', await UnitSyncService.sync(scraped, { write: WRITE }));
  if (!WRITE) console.log('[Sync] Nothing written. Pass --write to apply.');

  await mongoose.disconnect();
}

sync().catch((error) => {
  console.error('[Sync] Failed:', error);
  process.exit(1);
});

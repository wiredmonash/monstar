import fs from 'fs';

import UnitSyncService from '@domains/academics/units/unitSync.service';

/**
 * Prints, in Markdown, what one handbook scrape changes relative to another.
 * The "Refresh unit data" workflow uses it as the pull request body.
 *
 * Usage: npx tsx src/scripts/describeUnitChanges.ts before.json after.json
 */

const [before, after] = process.argv
  .slice(2)
  .map((file) => JSON.parse(fs.readFileSync(file, 'utf-8')));

console.log(UnitSyncService.describeChanges(before, after));

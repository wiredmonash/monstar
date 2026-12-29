import fs from 'fs';

import UnitSyncService from '@domains/academics/units/unitSync.service';

import { findMenuGaps } from './findMenuGaps';

/**
 * Prints, in Markdown, what one handbook scrape changes relative to another.
 * The "Refresh unit data" workflow uses it as the pull request body.
 *
 * Usage: npx tsx src/scripts/describeUnitChanges.ts before.json after.json
 */

const [before, after] = process.argv
  .slice(2)
  .map((file) => JSON.parse(fs.readFileSync(file, 'utf-8')));

// The workflow's pull request gets no CI run, so the reviewer learns it here
const gaps = await findMenuGaps(after);
if (gaps.length > 0) {
  console.log(
    [
      '> [!WARNING]',
      '> The unit list filters lack options that this data has, which hides units. Add them to `frontend/src/app/features/units/enums.ts` before merging:',
      ...gaps.map((gap) => `> - ${gap}`),
      '',
    ].join('\n')
  );
}

console.log(UnitSyncService.describeChanges(before, after));

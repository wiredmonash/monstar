import fs from 'fs';
import { isDeepStrictEqual } from 'util';

import 'dotenv/config';

import type { ScrapedUnit, UnitAssessments } from './assessments.types';
import { findHurdles, readAssessments } from './findHurdles';

const UNITS_PER_REQUEST = 10;

const [scrapeFile, assessmentsFile] = process.argv.slice(2);
const scrape: Record<string, ScrapedUnit> = JSON.parse(
  fs.readFileSync(scrapeFile, 'utf-8')
);
const years: Record<string, Record<string, UnitAssessments>> = fs.existsSync(
  assessmentsFile
)
  ? JSON.parse(fs.readFileSync(assessmentsFile, 'utf-8'))
  : {};

const year = Object.values(scrape)[0].handbook_year;
const before = years[year] ?? {};
const units: Record<string, UnitAssessments> = {};
const unread: [string, UnitAssessments][] = [];

for (const code of Object.keys(scrape).sort()) {
  const unit = readAssessments(scrape[code]);
  const same =
    before[code]?.rules === unit.rules &&
    isDeepStrictEqual(before[code].assessments, unit.assessments);

  if (same) units[code] = before[code];
  else if (unit.review.length > 0) unread.push([code, unit]);
  else units[code] = unit;
}

const save = () =>
  fs.writeFileSync(
    assessmentsFile,
    JSON.stringify(
      {
        ...years,
        [year]: Object.fromEntries(
          Object.keys(units)
            .sort()
            .map((code) => [code, units[code]])
        ),
      },
      null,
      2
    ) + '\n'
  );

save();
for (let i = 0; i < unread.length; i += UNITS_PER_REQUEST) {
  const batch = Object.fromEntries(unread.slice(i, i + UNITS_PER_REQUEST));
  Object.assign(units, await findHurdles(batch));
  save();
}

const toReview = Object.keys(units).filter(
  (code) => units[code].review.length > 0
);
console.log(
  `${toReview.length} units need a person to check their hurdles: ${toReview.sort().join(', ')}`
);

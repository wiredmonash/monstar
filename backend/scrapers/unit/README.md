# Monash handbook scraper

Scrapes unit data from the Monash handbook for MonSTAR. Go, standard library only.

Started as [saikumarmk/monash-handbook-scraper](https://github.com/saikumarmk/monash-handbook-scraper) at commit `1cc2867` (MIT, see LICENSE) and is changed here.

## Run

```bash
# About 15 minutes. Each step exits non-zero if it could not finish.
go run main.go --choice scrape --content units &&
  go run main.go --choice format --content units &&
  go run main.go --choice scrape --content requisites &&
  go run main.go --choice process
```

The output is `data/processed_units.json`. The "Refresh unit data" workflow runs these steps every three months and proposes the output as `backend/src/docs/sample-data/processed_units.json`. Merging that proposal runs `npm run sync:units`, which writes it to the database.

`data/formatted_units.json` also has each unit's assessments. To store their weights and hurdles, run this in `backend/` with `GEMINI_API_KEY` and `GEMINI_MODEL` set:

```bash
npx tsx src/scripts/updateAssessments.ts scrapers/unit/data/formatted_units.json src/docs/sample-data/assessments.json
```

Gemini looks for each hurdle's minimum mark and has to quote the handbook. `review` lists the assessments where it found none. Add those to `hurdles` by hand and take them out of `review`. A later run keeps them unless the handbook changes.

## Sources

- **Unit list:** `handbook.monash.edu/sitemap.xml`, current year only.
- **Unit pages:** the handbook's Next.js data URLs. Their build id changes on every handbook deploy, so each pass reads it from a live page.
- **Requisites:** MonPlan (`mscv.apps.monash.edu`) first. The handbook page's own requisite blocks add prohibitions, and stand in for prerequisites and corequisites when MonPlan has none, as for a unit new in next year's handbook.

## When it fails

- Failed or rate-limited units are retried up to 5 times, 7 minutes apart. Any left over fail the run.
- The format step fails if more than 1% of the listed units have no page.
- Any failed MonPlan request fails the run.

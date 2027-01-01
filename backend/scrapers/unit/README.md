# Monash handbook scraper

Scrapes unit data from the Monash handbook for MonSTAR. Go, standard library only.

Started as [saikumarmk/monash-handbook-scraper](https://github.com/saikumarmk/monash-handbook-scraper) at commit `1cc2867` (MIT, see LICENSE) and is changed here.

## Run

```bash
# About 15 minutes. Each step exits non-zero if it could not finish.
go run main.go --choice scrape --content units &&
  go run main.go --choice format --content units &&
  go run main.go --choice scrape --content electives &&
  go run main.go --choice process
```

The output is `data/processed_units.json`. The "Refresh unit data" workflow runs these steps every three months and proposes the output as `backend/src/docs/sample-data/processed_units.json`. Merging that proposal runs `npm run sync:units`, which writes it to the database.

## Sources

- **Unit list:** `handbook.monash.edu/sitemap.xml`, current year only.
- **Unit pages:** the handbook's Next.js data URLs. Their build id changes on every handbook deploy, so each pass reads it from a live page.
- **Requisites:** the requisite blocks on the handbook page. [monplan.json](monplan.json) fills in what a page has no block for: the last answers, from December 2026, of Monash's old course planner MonPlan. Monash has switched MonPlan off, so that file never changes.
- **Written rules:** what no other field can hold goes into `requisites.written` as text: the handbook's enrolment rules. A group marked `loosened` asks for less than the handbook does.
- **Electives:** [Monash Enrich](https://enrich.monash.edu), Monash's own elective finder. Its sitemap names every elective, and [electives.txt](electives.txt) keeps the unit codes. The process step marks these units unless they need another unit first, and puts their enrolment rules in two to four words of our own. [ADR 0024](../../../.docs/adr/0024-electives-from-monash-enrich.md) says why.

## When it fails

- Failed or rate-limited units are retried up to 5 times, 7 minutes apart. Any left over fail the run.
- The format step fails if more than 1% of the listed units have no page.
- Monash Enrich refuses some of GitHub's computers. The run then keeps the last `electives.txt` and shows a warning.

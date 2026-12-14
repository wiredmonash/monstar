# 📘🤖🧰  Monash Unit Handbook Scraper

A Go-based web scraper that extracts comprehensive unit, course, and Area of Study (AOS) data from Monash University's handbook and MonPlan APIs.

This copy lives in MonSTAR. It started as [saikumarmk/monash-handbook-scraper](https://github.com/saikumarmk/monash-handbook-scraper) at commit `1cc2867` (MIT, see LICENSE) and is changed here. The "Refresh unit data" workflow runs it monthly and proposes its output as `backend/src/docs/sample-data/processed_units.json`. Merging that proposal runs `npm run sync:units`, which writes the data to the database.

## 👍 Quick Start

```bash
# Full unit data collection (~15 minutes, longer if the handbook rate limits)
go run main.go --choice scrape --content units
go run main.go --choice format --content units
go run main.go --choice scrape --content requisites
go run main.go --choice process

# Output: data/processed_units.json (ready for database import)
# Every step exits non-zero if it could not finish, so chain them with &&
```

## 📝 Requirements

- Go 1.21.3 or higher
- Internet connection
- ~10 MB disk space for output files

## 🧱 Complete Data Flow Architecture

### High-Level Overview
![](docs/0_overview.svg)

### Detailed Command Flow with File Operations
![](docs/1_command_flow.svg)

### Command 1: Scrape Handbook (units/courses/aos)
![](docs/2_command1_scrape_handbook.svg)

### Command 2: Format Data
![](docs/3_command2_format_data.svg)

### Command 3: Scrape Requisites
![](docs/4_command3_scrape_requisites.svg)

### Command 4: Process (Final Merge)
![](docs/5_command4_process.svg)

### Complete File Dependency Graph
![](docs/6_complete_file_dependency_graph.svg)

### Data Structure Transformations
![](docs/7_data_structure_transformations.svg)

## 🧩 API Endpoints Reference
### 1. Handbook Sitemap
```
GET https://handbook.monash.edu/sitemap.xml
  -> lists the sitemap pages, each listing item URLs:
     https://handbook.monash.edu/{year}/{category}/{code}

GET https://handbook.monash.edu/current/units/{code}
  -> the embedded page data gives the year "current" stands for
     (implementation_year) and the BUILD_ID used below

Notes:
  - The sitemap covers every handbook year. Only the current year's items
    are kept.
  - This replaced the CourseLoop search API, which now answers 403.
```

### 2. Handbook Next.js Data API
```
GET https://handbook.monash.edu/_next/data/{BUILD_ID}/current/{category}/{code}.json
Parameters (query string):
  - year: "current"
  - catchAll: "current"
  - catchAll: "{category}"
  - catchAll: "{code}"

Response: {
  pageProps: {
    pageContent: {unit/course/aos data}
  }
}

Notes:
  - BUILD_ID: changes whenever the handbook site is deployed, so it is read
    from a handbook page before every scraping pass
  - category: "units", "courses", or "aos"
  - Rate limiting: returns {"message": "..."} when throttled
```

### 3. MonPlan Validation API
```
POST https://mscv.apps.monash.edu
Content-Type: application/json

Payload: {
  startYear: 2024,
  advancedStanding: [],
  internationalStudent: false,
  courseInfo: {},
  teachingPeriods: [{
    year: 2024,
    code: "S1-01",
    units: [{unitCode: "FIT2004", placeholder: false}],
    intermission: false,
    studyAbroad: false
  }]
}

Response: {
  courseErrors: [{
    title: "Error type",
    description: "Error details",
    level: "error",
    type: "validation",
    references: [{
      unitCode: "FIT2004",
      teachingPeriodCode: "S1-01",
      teachingPeriodStartingYear: 2024
    }]
  }]
}

Error Types:
  - "Prohibited unit"
  - "Have not enrolled in a unit"
  - "Have not completed enough units"
  - "Have not passed enough units"
  - "Missing corequisites"
  - "Not enough passed credit points"
  - "Not enough enrolled credit points"
  - "Permission is required for this unit"
```

## File Formats

### content_splits.json
```json
{
  "units": ["FIT2004", "FIT3171", "MTH1030", ...],
  "courses": ["C2001", "D3001", ...],
  "aos": ["COMPSCI05", "DATASCIENCE02", ...]
}
```

### prohibition_candidates.json
```json
[
  ["FIT2004", "FIT3155", "FIT2010"],
  ["MTH1030", "ENG1005", "MTH1035"]
]
```

### processed_units.json (Final Output)
```json
{
  "FIT2004": {
    "title": "Algorithms and data structures",
    "code": "FIT2004",
    "credit_points": "6",
    "level": 2,
    "sca_band": 2,
    "academic_org": "Faculty of Information Technology",
    "school": "Faculty of Information Technology",
    "handbook_year": 2027,
    "offerings": [...],
    "requisites": {
      "permission": false,
      "prohibitions": ["FIT3155"],
      "corequisites": [],
      "prerequisites": [{
        "NumReq": 1,
        "units": ["FIT1008", "FIT1054"]
      }],
      "cp_required": 0
    }
  }
}
```

Requisites come from MonPlan first. The handbook's own requisite blocks fill two gaps:
- **Prohibitions** also include every unit in the handbook's prohibition blocks. MonPlan only confirms prohibitions between units that are both still in the handbook, and a replaced unit is recognised by its successor prohibiting it.
- **Prerequisites and corequisites** fall back to the handbook's blocks when MonPlan returns none, which is the case for a unit that is new in next year's handbook.

## 📑 Command Reference

### Scrape Commands
```bash
# Scrape handbook data
go run main.go --choice scrape --content units
go run main.go --choice scrape --content courses
go run main.go --choice scrape --content aos

# Scrape requisite data (requires formatted_units.json)
go run main.go --choice scrape --content requisites
```

### Format Commands
```bash
# Format scraped data
go run main.go --choice format --content units
go run main.go --choice format --content courses
go run main.go --choice format --content aos
```

### Process Command
```bash
# Merge formatted units with requisites (final step)
go run main.go --choice process
```

## ❓ Troubleshooting

### "Could not find units.json"
**Cause**: Trying to format before scraping
**Solution**: Run `go run main.go --choice scrape --content units` first

### Rate limiting errors
**Cause**: Too many requests to Handbook API
**Solution**: The scraper automatically retries with 7-minute pauses. Wait for completion.

### Missing requisites
**Cause**: Process step not run or requisite files missing
**Solution**: Ensure `data/raw_prerequisites.json` and `data/raw_prohibitions.json` exist, then run process

## Architecture Notes

- **Concurrency**: 10 parallel workers for scraping
- **Rate Limiting**: 7-minute pauses between retry attempts
- **Retry Logic**: Up to 5 attempts for failed units, then the run fails
- **Completeness**: The format step fails if more than 1% of the indexed units are missing
- **Memory**: Loads all data into memory before writing
- **Dependencies**: Standard library only (no external packages)

## License

See LICENSE file for details.

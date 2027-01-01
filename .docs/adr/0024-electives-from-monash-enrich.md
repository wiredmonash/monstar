---
title: Take the list of electives from Monash Enrich
status: accepted
date: 2027-01-02
tags: [backend, infra, product]
---

# Take the list of electives from Monash Enrich

## Context

The handbook doesn't say which units are electives. Many units without a prerequisite are still closed to most students, because they belong to one course.

Monash has its own elective finder, [Monash Enrich](https://enrich.monash.edu). Its sitemap is public and names every elective, 264 on 1 January 2027, and its `robots.txt` lets everyone read it. That makes it different from the SETU data Monash had us remove ([ADR 0013](0013-remove-setu-data.md)), which was confidential.

## Decision

Each refresh of the unit data reads that sitemap once and keeps the unit codes in [electives.txt](../../backend/scrapers/unit/electives.txt). We take nothing else from the site. From the codes and the handbook, the scraper gives a unit one of two marks:

- `open`: it is on the list, at level 1 to 3, and needs no other unit first.
- `ask`: it isn't on the list, but the handbook shows nothing against it. Education, Law and Pharmacy are left out, because they only take their own students.

A condition is in two to four words of our own, such as "After 8 units", because the handbook's sentences belong to Monash. [electives.go](../../backend/scrapers/unit/process/electives.go) turns a rule into these words. A rule it doesn't know in full becomes "Check the handbook", so no rule is half told and nobody has to keep the wording up to date.

Monash Enrich refused one of the 26 GitHub computers we tried. When a refresh can't read the list, or gets less than half of it, it keeps the last `electives.txt`.

We rejected these:

- **The handbook alone:** it would show units that students can't take.
- **Asking Monash Enrich when a student opens the page:** the page would stop working with that site.
- **Monash's own sentences for the conditions:** they would put about 570,000 characters of Monash's text in this repository.

## Consequences

- If Monash Enrich closes or changes its addresses, MonSTAR keeps the last list. Newer electives are then missing, and a warning on the "Refresh unit data" run is the only sign.
- A change on Monash Enrich takes up to three months to reach students.
- New wording for a condition shows after the next refresh.

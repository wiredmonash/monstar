---
title: Keep the jobs page as a noticeboard in the repo
status: accepted
date: 2026-12-31
tags: [frontend, backend, product]
---

# Keep the jobs page as a noticeboard in the repo

## Context

The jobs page showed job ads from a Notion page that one volunteer kept by hand. They stopped in March 2026. Later Notion changed its private API, and the page stayed empty.

An ad lasts a few weeks, so a list of ads goes stale once nobody looks after it. The places behind the ads last. A student team wants the same roles each year and takes people around the same time.

## Decision

The page lists places: student teams, volunteer groups and employers that take Monash students. Each one has its roles, its usual opening time and a link to its own page, where students apply. The list is one file, [places.ts](../../frontend/src/app/features/jobs/places.ts), so the page needs no API or database.

We check the list twice a year, before O-Week and before Semester 2. A [workflow](../../.github/workflows/check-noticeboard.yml) opens an issue when it's time:

1. Open the link of each place.
2. Change the roles that are different, and remove a place that has closed.
3. Give each role that takes people now a `closes` date. If the place names no date, set `seenOpen` to today: the page then counts the role as open for 60 days.
4. Set `LAST_CHECKED` to today. Students see this date on the page.

Paid jobs, volunteering and student teams each have their own address, because students search for them separately. We don't add Google's `JobPosting` data. Google only allows it on a page about a single job, posted with the employer's permission, and can penalise a site for ads that have closed.

We rejected these:

- **Monash's student jobs board:** it blocks scripts, and we'd need the university's permission.
- **Monash's careers site:** its jobs are for staff.
- **A script that reads each team's website:** each site has its own layout, and many clubs have none.
- **Club reps who post roles themselves:** that needs new accounts, approvals and someone to moderate.

## Consequences

- If we skip a check, roles with a date still move out of "Open now" by themselves. New teams, new roles and dead links wait for the next check.
- Students read about a place on MonSTAR and apply on the place's own page.
- A new place needs a pull request, or an email to us.

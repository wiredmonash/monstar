---
title: Run the course planner in the browser
status: accepted
date: 2026-12-27
tags: [frontend, backend, architecture]
---

# Run the course planner in the browser

## Context

MonSTAR keeps most logic behind backend APIs, so we asked whether the course planner's auto-planner belongs there too. It orders the wanted units and adds what they need. It reads public unit data and stores nothing.

- The page checks the plan after each change, which takes about 1 ms in the browser. A request for each change would make the page wait for the network, so the browser needs the rules in any case.
- The auto-planner is pure computing. A plan of 8 to 16 units often takes 1.5 s, and the search stops after 10 s. Vercel's free plan ([ADR 0010](0010-migrate-to-vercel.md)) gives the whole site [4 hours of CPU time a month](https://vercel.com/docs/plans/hobby). That is enough for about 9,600 such plans and nothing else, and Vercel can pause a site that uses more.
- The checks and the auto-planner share `rules.ts`. The frontend and backend have no shared package, so a backend auto-planner would need its own copy of the rules. When two copies differ, the planner suggests plans that the page marks as wrong.

## Decision

The browser checks and orders plans, with the code in [`features/planner/engine/`](../../frontend/src/app/features/planner/engine/). The backend serves the unit rules (`GET /api/v2/planning/units`) and stores the plans that students save.

For other features: logic goes behind an API when it needs the database or a secret, or when other people rely on its result.

## Consequences

- Planning costs the site no CPU time, however many students use it.
- A slow phone gets less searching done before the time limit, so it can end up with a worse plan or none.
- The engine is plain TypeScript without Angular, so it can move to the backend later. Reasons to move it: a second client such as a mobile app, phones that turn out too slow, or leaving the free plan.

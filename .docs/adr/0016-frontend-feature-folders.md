---
title: Organise the frontend by feature
status: accepted
date: 2026-12-16
tags: [frontend, architecture]
---

# Organise the frontend by feature

## Context

The frontend grouped code by kind: pages in `routes/`, and everything else in `shared/components/`, `shared/services/`, `shared/models/` and `shared/pipes/`. Review code sat in four of those folders, and 11 of the entries in `shared/` served a single page. We compared four layouts: tidying `shared/`, keeping `routes/` and splitting `shared/` by topic, feature folders with the pages inside, and copying the backend's bounded contexts ([ADR 0015](0015-ddd-bounded-contexts.md)).

## Decision

Group `frontend/src/app/` by feature, with each page inside its feature. `layout/` holds what surrounds every page, and `shared/` holds code that knows nothing about any feature.

- ESLint stops `shared/` importing from `features/` or `layout/`, and `features/` importing from `layout/`.
- A feature can use another feature's components, services and models, but not its pages.
- Features have no `index.ts`, unlike the backend's contexts. Pages mix features, so a public API file for each would add a layer without hiding much.

## Consequences

- Code for one topic sits in one folder, and contributors navigate by topic.
- `units`, `reviews` and `users` depend on each other: a unit page shows review cards, a review card reads the signed-in user, and a profile shows reviews.
- Reviewers must catch a feature importing another feature's page. Lazy loading makes that costly, because it pulls the page's code into another download.
- The frontend and backend use different layouts, so a feature's folder names do not always match its backend context.

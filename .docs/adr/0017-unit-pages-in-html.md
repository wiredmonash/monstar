---
title: Ship unit pages with their content in the HTML
status: accepted
date: 2026-12-25
tags: [frontend, backend, seo, infra]
---

# Ship unit pages with their content in the HTML

## Context

Every unit URL answered with the same empty `index.html` and status 200, even for codes that do not exist. Search engines, AI crawlers and link previews that run no JavaScript saw the home page's title and no content, and a phone showed nothing until Angular had started ([#237](https://github.com/wiredmonash/monstar/issues/237)). There are 5,370 units. Handbook data changes a few times a year, ratings change daily, and the site runs on Vercel's free plan. We compared three ways to put the content in the HTML:

- **One file per unit at build time.** It adds 5,370 files and about 364 MB to every deployment, the build needs the production database, and ratings stay old until the next deployment.
- **Angular prerendering or SSR.** Three attempts to prerender 201 unit pages with `@angular/ssr` 18 gave no usable build. The app reads `window` and `document` throughout, and the home page never settles. Hydration also requires the server and the browser to draw the same DOM, which the sign-in state and PrimeNG 17 make hard.
- **One function that fills in the built `index.html`, behind the CDN.** A page costs about 1 ms of CPU, and only when the CDN has no fresh copy.

## Decision

The Express function answers `/unit/:code` with the built `index.html`, filled with the unit's title, tags, JSON-LD and content.

- `frontend/src/unit-page/` holds the renderer. It runs after `ng build`, which gives it the built `index.html` and the components' own stylesheets, and it shares the SEO text, sort order and links with the app. The backend's `vercel-build` copies the result, so `vercel.json` builds the frontend first.
- The content sits inside `<app-root>`, which Angular empties when it starts. The unit travels along as JSON for Angular's `TransferState`, so Angular draws the same page at once and then asks the API for fresh numbers.
- The CDN keeps a page for five minutes and never serves an older copy. An unknown code gets a 404, kept as long.
- Reviews ship without their authors. Names appear once the API answers.
- Reviews keep their places when the API's list differs from the HTML: new ones go last and a deleted one leaves a marked gap, until the visitor sorts or loads the page again. While the list is still below the screen, it simply takes the API's order. Correcting the scroll position instead cannot hold everything on the screen when something above the first review is visible too.
- The page holds at most 2 MB of reviews, most liked first. If some do not fit, Angular gets no unit with the page and loads it from the API, as it did before. Vercel [answers 500](https://vercel.com/docs/functions/limitations#response-body-size) to a function response over 4.5 MB. Two reviews at the API's 100 KB limit can pass that, because each unit code in them becomes a link.

## Consequences

- Anything that reads HTML gets the unit's title, description, ratings and reviews, and unknown codes answer 404.
- The renderer repeats the markup of the unit page's components. A change to their templates needs the same change in `render.ts`, or the page moves when Angular starts.
- Every value goes through the `markup` template tag, which escapes it. Nothing else may build HTML there.
- A deleted or edited review can stay in the HTML for up to five minutes. A search engine's own copy lasts until it visits again.
- `ng serve` still serves the empty page, because only `backend/index.js` loads the renderer.

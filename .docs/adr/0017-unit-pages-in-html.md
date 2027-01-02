---
title: Ship unit pages with their content in the HTML
status: accepted
date: 2026-12-31
tags: [frontend, backend, seo, infra]
---

# Ship unit pages with their content in the HTML

## Context

Every unit URL answered with the same empty `index.html` and status 200, even for codes that do not exist. Google runs JavaScript and sees the unit anyway, but most AI crawlers and link previews run none, so they saw the home page's title and no content ([#237](https://github.com/wiredmonash/monstar/issues/237)). There are over 6,000 units, and 126 of them have a review. The site runs on Vercel's free plan. We compared four ways to put the content in the HTML:

- **One file per unit at build time.** It adds 5,370 files and about 364 MB to every deployment, the build needs the production database, and ratings stay old until the next deployment.
- **Angular prerendering or SSR.** Three attempts to prerender 201 unit pages with `@angular/ssr` 18 gave no usable build. The app reads `window` and `document` throughout, and the home page never settles.
- **The finished page, drawn by the server.** This worked, and commit 569a0925 still has it. A slow phone showed the page after 3 seconds instead of 6. It also took about 950 more lines: a second copy of the unit page, the top bar, the side menu and the 404 page, which every change to those had to repeat, and code to keep things in place while Angular took over.
- **The title, the tags and plain text.** Crawlers get the same as from the finished page, and what the page looks like stays in one place.

## Decision

The Express function answers `/unit/:code` with the built `index.html`, filled with the unit's title, tags, JSON-LD and plain text.

- `frontend/src/unit-page/render.ts` fills it in and shares the SEO text with the app. It is bundled after `ng build`, which gives it the built `index.html`. The backend's `vercel-build` copies the bundle, so `vercel.json` builds the frontend first.
- The text sits inside `<app-root>`, where Angular replaces it when it starts. Until then a style hides it, so nobody sees a bare page. It is not in `<noscript>`, because some crawlers skip that.
- The page brings its own title and canonical link, and the app leaves both alone until the API answers. A search engine may read the page before that.
- An unknown code gets the plain app with status 404, and the app then shows its 404 page. When the database fails, the plain app goes out with status 503 and stays out of the CDN, so a crawler comes back later.
- The CDN keeps a page for five minutes. The route comes before the CSRF middleware, because the CDN keeps nothing that sets a cookie.
- `/electives` gets the same, with every elective and what it is marked on. After five minutes the CDN sends the old copy once more while it fetches a new one, so visitors rarely wait for the function. Unit pages don't do that, because a deleted review would stay longer.
- `/jobs` and its three kinds are files that the build writes, because their places are in the code. They need no function. A file doesn't know today's date, so its text gives closing dates and the day a role was seen open, not what is open now. A new kind also needs its address in `vercel.json`.
- Reviews go out without their authors, because a username defaults to a student's authcate and search engines keep what they read. The structured data says "Anonymous", since Google requires an author.

## Consequences

- Anything that reads HTML gets the unit's title, description, ratings and reviews, and unknown codes answer 404.
- Visitors see the same page as before, and no sooner.
- A new fact on the unit page reaches these crawlers only with a line of text in `render.ts`.
- Text goes into the HTML through `element` or `escapeHtml`. Nothing else may put it there.
- A deleted or edited review can stay in the HTML for up to five minutes. A search engine's own copy lasts until it visits again.
- If the function cannot start, unit pages and `/electives` fail, where the static page used to load.
- `ng serve` still serves the empty page, because it runs neither `backend/index.js` nor the step after `ng build`.

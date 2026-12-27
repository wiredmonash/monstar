# App structure

Angular 18, standalone components only (no NgModules). Code is grouped by feature, and each page lives inside its feature.

- [features/](features/): one folder per topic, holding its pages, components, services, models and pipes.
  - [units/](features/units/): the unit list, unit page, unit map and unit card.
  - [reviews/](features/reviews/): the review card, the write-review dialog and ratings. It has no page of its own.
  - [users/](features/users/): the sign-in and profile pages, the signed-in user and the auth interceptor.
  - [auto-save/](features/auto-save/): keeps marks and course plans in the account. It has no page of its own.
  - [notifications/](features/notifications/): the popup in the navbar and its cards.
  - [planner/](features/planner/): the course planner. [engine/](features/planner/engine/) holds its rules and auto-planner, which know nothing about Angular.
  - [jobs/](features/jobs/): the student roles board.
  - [grades/](features/grades/): the grade calculator. [auto-save/](features/auto-save/) keeps the marks; the maths is in [grade-math.ts](features/grades/engine/grade-math.ts).
  - [home/](features/home/): the landing page.
  - [info/](features/info/): the about, changelog, terms, privacy and 404 pages.
- [layout/](layout/): what surrounds every page: navbar, footer and click burst.
- [shared/](shared/): code that knows nothing about any feature, such as SEO, viewport size, CSRF tokens and site constants.
- [styles/](styles/): SCSS variables and mixins, imported by name (`@import 'variables'`).
- [app.routes.ts](app.routes.ts): which page each URL opens.

## Where a file goes

- One component uses it: next to that component.
- Several parts of one feature use it: at the top of that feature's folder.
- It knows nothing about any feature: [shared/](shared/).

## Imports

- Use `@features`, `@layout` or `@shared` (from [tsconfig.json](../../tsconfig.json)) to reach another folder, and a relative path inside your own feature.
- `shared/` cannot import from `features/` or `layout/`, and `features/` cannot import from `layout/`. ESLint enforces both.
- A feature can use another feature's components, services and models, but never its pages. Each page is its own download, so importing one pulls its code into another page's. Nothing enforces this, so check it in review.

## Conventions

- New page: add a folder to its feature and register it in [app.routes.ts](app.routes.ts) with `loadComponent`, so its code stays out of the first download.
- Set `standalone: true` explicitly on components, directives, and pipes. Implicit standalone starts in Angular 19 and omitting it here breaks the build.
- Take API URLs from the [environments/](../environments/) constants (`apiUrl`, `apiV2Url`); don't hardcode `/api/v1` in services.
- The Angular 18 rules in [AGENTS.md](../../../AGENTS.md) cover which newer-Angular APIs don't exist here.

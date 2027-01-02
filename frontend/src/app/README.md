# App structure

Angular 18, standalone components only (no NgModules). Code is grouped by feature, and each page lives inside its feature.

- [features/](features/): one folder per topic, holding its pages, components, services, models and pipes.
  - [units/](features/units/): the unit list, unit page, unit map, unit card and the page of [electives](features/units/electives/).
  - [reviews/](features/reviews/): the page to write or edit a review, the review card and ratings.
  - [users/](features/users/): the sign-in and profile pages, the signed-in user, their student key and the auth interceptor.
  - [auto-save/](features/auto-save/): encrypts marks and timetables and keeps them in the account. It has no page of its own.
  - [notifications/](features/notifications/): the popup in the navbar and its cards.
  - [jobs/](features/jobs/): the noticeboard of paid jobs, volunteering and student teams. The list is in [places.ts](features/jobs/places.ts), and [ADR 0022](../../../.docs/adr/0022-noticeboard-in-the-repo.md) says how to keep it current.
  - [grades/](features/grades/): the grade calculator. [auto-save/](features/auto-save/) keeps the marks; the maths is in [grade-math.ts](features/grades/engine/grade-math.ts).
  - [free-time/](features/free-time/): groups of friends who see when they are all free. [auto-save/](features/auto-save/) keeps the student's own timetable, and [free-time.service.ts](features/free-time/free-time.service.ts) encrypts what the group sees. [ADR 0025](../../../.docs/adr/0025-share-busy-times-encrypted.md) says why.
  - [perks/](features/perks/): the vending machine of discounts and free things for students. The list is in [perks.ts](features/perks/perks.ts), and [ADR 0029](../../../.docs/adr/0029-perks-that-last.md) says what belongs in it.
  - [home/](features/home/): the landing page.
  - [info/](features/info/): the about, changelog, terms, privacy and 404 pages.
- [layout/](layout/): what surrounds every page: navbar, footer and click burst.
- [shared/](shared/): code that knows nothing about any feature, such as the dropdown, SEO, viewport size, CSRF tokens and site constants.
- [styles/](styles/): SCSS variables and mixins, imported by name (`@import 'variables'`).
- [app.routes.ts](app.routes.ts): which page each URL opens.

The [coding standards](../../../.docs/coding-standards.md) say where a new file goes, what to call it and what it can import.

## Conventions

- New page: add a folder to its feature and register it in [app.routes.ts](app.routes.ts) with `loadComponent`, so its code stays out of the first download. A page with a guard needs `loadChildren`, like `/grades`: with `loadComponent` it stays empty when its download ends during the check.
- Set `standalone: true` explicitly on components, directives, and pipes. Implicit standalone starts in Angular 19 and omitting it here breaks the build.
- Take API URLs from the [environments/](../environments/) constants (`apiUrl`, `apiV2Url`); don't hardcode `/api/v1` in services.
- The Angular 18 rules in [AGENTS.md](../../../AGENTS.md) cover which newer-Angular APIs don't exist here.

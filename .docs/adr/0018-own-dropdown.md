---
title: Build dropdowns ourselves on the Angular CDK
status: accepted
date: 2026-12-26
tags: [frontend]
---

# Build dropdowns ourselves on the Angular CDK

## Context

[ADR 0002](0002-primeng-ui-library.md) picked PrimeNG for interactive components. Its dropdowns open a square panel in another font, so the unit list, the jobs board and the write-review form restyled them through `::ng-deep`. PrimeNG 18 replaces the theming system behind those styles, and the Angular upgrade needs PrimeNG 18 or later.

`@angular/cdk` was already installed. Its listbox handles keys, focus, type to jump and roles, and leaves the markup and styles to us. Its overlay places a panel on top of the page, but brings about 44 kB of code (minified) and a global stylesheet.

## Decision

Pickers use [`app-dropdown`](../../frontend/src/app/shared/dropdown/dropdown.component.ts) in `shared/`. It covers single and multiple choice, and binds with `ngModel` or a form control.

- It offers options only. Nobody can type a value that does not exist.
- Its styles live in the component. A page sets the width and nothing else, without `::ng-deep`.
- The panel is a [popover](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API), which the browser draws on top of everything else. Every major browser has had it since January 2025. We place the panel ourselves instead of loading the CDK's overlay.
- PrimeNG stays for the other components. This narrows ADR 0002 and does not replace it.

## Consequences

- Pickers look like the rest of the site, and the PrimeNG upgrade has less to restyle.
- We maintain about 250 lines of TypeScript, the template, the styles and their tests. The CDK's major version has to match Angular's, so both upgrade together.
- PrimeNG's paginator contains its own dropdown for the rows per page. That one stays as long as the unit list has the paginator.
- The write-review form keeps PrimeNG's dropdowns until its replacement in #251.

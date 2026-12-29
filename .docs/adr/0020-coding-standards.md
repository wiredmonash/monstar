---
title: Write coding standards and let ESLint enforce them
status: accepted
date: 2026-12-29
tags: [frontend, backend, process]
---

# Write coding standards and let ESLint enforce them

## Context

MonSTAR's rules were spread over two READMEs, `AGENTS.md` and review comments. Agents write much of the code. They can miss a sentence in a document, but not a failing check. ESLint only warned about `any`, so 26 of them piled up, and it skipped the backend's tests.

69 pull requests were open when we wrote this, and a new rule turns one red if its code breaks that rule. So we ran every candidate over all of them first.

## Decision

[One page](../coding-standards.md) covers the frontend and the backend. It's for new code: older files keep their names and comments.

**File names** follow Angular 18's `name.type.ts`. We add six endings of our own: `.schema.ts`, `.types.ts`, `.helper.ts`, `.handler.ts`, `.seo.ts` and `.mixins.scss`. Calculations that don't need Angular go in an `engine/` folder.

**ESLint** now fails on:

- `any`, also in the backend's tests.
- A `switch` that misses a case.
- An import past a backend domain's `index.ts`, or of another feature's page. The pages are read from `app.routes.ts`, so a new one counts straight away.
- Angular's recommended rules, and a component without `standalone: true`.

Comments that switch a rule off no longer work.

**Comments** stay out of new code. A reason goes in the commit message, the pull request or a decision record.

**Ponytail** runs at its strictest level, ultra, for anyone who opens the repo in Claude Code with the plugin installed. It makes the agent question whether code has to exist before writing it.

We left these out:

- **`$any()` in templates, `!` and `as`:** 4, 12 and 16 of the open pull requests use them.
- **Forgotten promises in the frontend:** 15 places, nearly all `router.navigate()`, and 7 of the open pull requests.
- **Values that are `any` without saying so:** about 230 places, most of them in the backend, where Express and Mongoose hand them out.
- **Comments:** the code has about 2,000 lines of them.

## Consequences

- A rule can only be relaxed in `eslint.config.mjs`, where a reviewer sees it.
- Reviewers have to catch the four things we left out. Each can become a rule once the open pull requests are merged.
- ESLint accepts `unknown` everywhere, so reviewers also have to catch one that hides a type we know.
- `user.service.ts` is exempt from the `index.ts` rule. The `index.ts` of units also loads the unit routes, and those need the user middleware before it exists.
- Contributors who install ponytail run its hooks on their machine. They don't get new versions by themselves.

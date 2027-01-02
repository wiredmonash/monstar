# Coding standards

How MonSTAR's code is organised, named and typed. The [decision records](adr/) explain why.

These rules are for new code. Older code breaks some of them: leave it alone unless your change is about it.

ESLint checks what it can. When it reports something, fix the code. A comment that switches a rule off does nothing here.

## Write less

Make the smallest change that does the whole job. Stop at the first of these that works:

1. Leave it out, because nobody asked for it.
2. Use what this repo already has.
3. Use what the browser, Angular, PrimeNG, Express or Mongoose gives you.
4. Use a package we already install.
5. Write it, as short as it can be while still easy to read.

Delete what your change leaves unused, and don't add code for a later pull request. Don't save lines on error handling, security, accessibility or checking data that comes in.

## Where a file goes

The frontend is grouped by [feature](../frontend/src/app/README.md):

- One component uses it: next to that component.
- Several parts of one feature use it: at the top of that feature's folder.
- It calculates something and needs nothing from Angular: an `engine/` folder in the feature.
- It knows nothing about any feature: `shared/`.

The backend is grouped by [domain](../backend/src/README.md):

- It belongs to one part of MonSTAR, such as units or reviews: that part's folder in `domains/`.
- It connects several domains to something outside, such as MongoDB: `infrastructure/`.
- It knows nothing about any domain: `shared/`.

## File names

The ending says what a file is, and the class name has it too: `unit-list.component.ts` holds `UnitListComponent`. Put hyphens between words in the frontend, and use camelCase in the backend, as in `unitSync.service.ts`.

Run `npx ng generate component features/units/unit-tag` in `frontend/` to get a new component with the right names.

| Frontend ending                                             | What it is                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `.component.ts`, `.component.html`, `.component.scss`       | A component, in its own folder                                                |
| `.service.ts`                                               | A class with `@Injectable`, also when it only keeps state                     |
| `.directive.ts`, `.pipe.ts`, `.guard.ts`, `.interceptor.ts` | Angular's other building blocks                                               |
| `.resolver.ts`                                              | What a page waits for before it opens                                         |
| `.schema.ts`                                                | The shape of what our API returns                                             |
| `.types.ts`                                                 | Other types, named after the file or feature they belong to                   |
| `.helper.ts`                                                | Functions that several files use. If one file uses it, keep it in that file   |
| `.handler.ts`                                               | A function you give to Angular's setup, such as `navigation-error.handler.ts` |
| `.seo.ts`                                                   | A page's title, description and keywords                                      |
| `.mixins.scss`                                              | Sass mixins that several components use                                       |
| no ending                                                   | A file in `engine/`, or one named after its class                             |
| `.spec.ts`                                                  | The tests of the file with the same name                                      |

| Backend ending                                        | What it is                                              |
| ----------------------------------------------------- | ------------------------------------------------------- |
| `.routes.ts`                                          | Which URL runs which controller method                  |
| `.controller.ts`                                      | Reads the request, calls a service and sends the answer |
| `.service.ts`                                         | What the app does                                       |
| `.repository.ts`                                      | Database queries                                        |
| `.model.ts`                                           | A Mongoose schema, with the limits on what it stores    |
| `.types.ts`                                           | Types, taken from the model if there is one             |
| `.gateway.ts`                                         | Calls to another site's API                             |
| `.middleware.ts`                                      | Express middleware                                      |
| no ending                                             | Plain functions, such as `asyncHandler.ts`              |
| `.service.test.ts`, `.api.test.ts`, `.routes.test.ts` | Tests. Vitest skips a test file with any other ending   |

Leave out a layer that would only pass the call on. New files have no `.v1.` or `.v2.` in the name, because the URL already has the version.

## Imports

In the frontend, use `@features`, `@layout` or `@shared` to reach another folder, and a relative path inside your own feature. ESLint stops these:

- `shared/` importing from `features/` or `layout/`.
- `features/` importing from `layout/`.
- A feature importing another feature's page. Each page is its own download, and the import would pull one into the other.

In the backend, use `@domains`, `@infrastructure` or `@shared`, and a relative path inside your own folder. Import another domain's code from its `index.ts`, as in `@domains/academics/units`. A model is the exception, and [the backend guide](../backend/src/README.md#import-rules) says why. Inside `domains/`, ESLint reports any other import that goes past an `index.ts`. Write `import type` for types.

## Types

- Write the type a value really has. Don't use `any`, and don't swap it for `unknown` or `as` to get past ESLint. `unknown` is only for something you can't know, such as a caught error, and you check what it is before you use it.
- `!`, `as` and `$any()` in a template hide mistakes too, and ESLint lets them through. If something can be missing, deal with that. If you need an element from a template, name it: `<input #box (input)="rename(box.value)" />`.
- Types go in a `.types.ts` file, also when only one file uses them. In the frontend, our API's data goes in a `.schema.ts` file instead. Tests keep their own types.
- A type starts with `I` when it comes from a Mongoose model, or when it describes our API's data in a `.schema.ts` file, as in `IUnit`. Other types have no prefix, as in `UnitFilters`.
- Take a type from where it's defined, as in `DocOf<typeof Unit>` or `ChangelogEntry['content']`, so there's one place to change it.
- `req.body`, `JSON.parse()` and `http.get<T>()` don't check anything. Trust our own API, and check what a person or another site sends.
- Limits on a stored value, such as its length, go in the Mongoose model. Breaking one gets a 400 without any code in the service. An update needs `runValidators: true` for this.
- A `switch` over a fixed set of values names each of them, even with a `default`. ESLint reports a missing one.

## Angular 18

Follow the [Angular 18 style guide](https://v18.angular.dev/style-guide). Plain angular.dev describes a newer version, with other file names and functions we don't have.

- Use `input()`, `output()` and `viewChild()` in a new component, not the decorators, and `inject()` to get a service.
- Keep what a template shows in a `signal()`, and what follows from it in a `computed()`. Don't use `effect()` to copy one into the other.
- Write `@if`, `@for` and `@switch` in templates, and let `@for` track an id.
- Put listeners and bindings on the component's own element in `host`, not in `@HostListener` or `@HostBinding`.
- A component shows things and reacts to clicks. Requests go in a service.

## Speed

- An animation that never stops may only change `transform`, `translate`, `rotate` or `opacity`. Anything else, such as `background-position`, makes the browser redraw for as long as the page is open.
- Use `@if` to leave out a large part that nobody sees, such as a form or a carousel. Hiding it with CSS still builds it.

## When something fails

- Anything that loads can fail, so decide what the student sees then. `UnitMapComponent` has `loadFailed` for this. If a button's action fails, show a toast with `MessageService`.
- In the backend, throw an error from `@shared/errors/errors`, such as `Error404NotFound`, and wrap the handler in `asyncHandler`. `errorMiddleware` sends the answer.
- Wait for every promise. ESLint reports a forgotten one in the backend, but not in the frontend.

## Words

Use the words in the [glossary](../.contextive/definitions.yml), both in the code and on the screen. When something new needs a name, add it there.

## Comments

New code has no comments. If something needs explaining, give it a better name or a smaller function. If the reason behind it matters, put it in the commit message, the pull request or a decision record. The same goes for a shortcut with a known limit, so don't write ponytail's `shortcut:` comments.

The one exception is a line that a tool reads, such as `#swagger`, `@vite-ignore` or `prettier-ignore`.

## Commits

- One topic per commit, with a [conventional commit](https://www.conventionalcommits.org) message and the feature as its scope, such as `fix(reviews): keep the draft when saving fails`. Run `make hooks` once to have Git check the format.
- Before you push, run `npm run lint` in `frontend/` or `backend/`. CI runs it again, with the build, the tests and Prettier.

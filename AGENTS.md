# Agent Guidelines You Must Follow

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

## Read the Docs First

- [.docs/coding-standards.md](.docs/coding-standards.md): where files go, what to call them, types, and no comments in new code.
- [.docs/adr/](.docs/adr/): what was decided and why. If a change goes against one of these, say so before making it.
- [.contextive/definitions.yml](.contextive/definitions.yml): the words to use in the code and on the screen.

Work at ponytail ultra: before you write code, question whether it has to exist. Where ponytail and the coding standards differ, follow the standards.

When a check fails, fix the code. Don't switch the rule off or cast the error away.

## Keep Pull Requests Short

Fill in the [pull request template](.github/pull_request_template.md). Read it first, because `gh pr create --body` skips it.

- A pull request says what it does in one to three points, a sentence each. No headings or tables.
- If someone has to do something before or after the merge, make that one of the points.
- Screenshots go in a comment, because designs change.
- Test results and other details go in your reply to the user.

## Agents Run Dev Servers on the Host, Not Docker

The compose environment (compose.yaml) exists for human development. Agents run the app the host way:

- Main checkout: `make dev` (frontend 4200, backend 8080).
- Worktrees: the preview-worktree scripts in `.agents/skills/preview-worktree/`, which allocate per-worktree port slots (4201-4209).

compose.yaml hardcodes ports 4200/8080, so an agent-launched compose project collides with the developer's own running stack, and image builds burn minutes per worktree that the host method does not. Touch Docker only when the task is about the Docker setup itself or the user asks for it.

## Vercel Previews Use the Development Database

Vercel allows 100 deployments a day, skipped builds included, so only `main` and branches named `preview/<name>` deploy.

- If someone will have to look at the change in a browser, name the branch `preview/<name>` from the start. Every push to it uses a deployment, so push when there is something new to look at, not after every commit.
- Give any other branch a normal name. If it needs a preview after all, push a new commit with the same files, because Vercel ignores a commit it has already seen on another branch. Delete the extra branch after the merge.

```
git push -f origin "$(git commit-tree 'HEAD^{tree}' -p HEAD -m preview):refs/heads/preview/<name>"
```

Previews run on the shared `dev_test` database and have no production secrets, so when a change needs a new secret in Vercel, ask the user to add it for Production only.

## Frontend Is Angular 18

Rules for `frontend/` (don't apply newer-Angular idioms):

- Always set `standalone: true` explicitly on components, directives, and pipes — implicit standalone starts in v19 and omitting it here breaks the build.
- `linkedSignal()`, `resource()`, `httpResource()`, and Signal Forms (`@angular/forms/signals`) do not exist in v18. Use `computed()`, `toSignal()`, and classic `HttpClient`/Reactive Forms instead.
- Writing to a signal inside `effect()` requires `{ allowSignalWrites: true }` in v18.
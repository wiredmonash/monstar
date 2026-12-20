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

## Agents Review on a Draft PR, Not on Local Servers

Builds, test suites and previews run in the cloud, so several agent sessions can share one machine without stalling it.

- **Open a draft PR at the first real commit** and push work in progress to it. The user reviews the work there, so do not hold it back uncommitted. Mark the PR ready (`gh pr ready`) only once the user approves.
- **Leave full test runs and builds to CI.** Every push to a PR builds both packages, runs both test suites and checks formatting (`.github/workflows/`) in about two minutes. Locally, run at most the spec files you touched, and Prettier on the files you changed. Follow the run with `gh pr checks --watch` and fix what fails.
- **Leave the preview to Vercel.** About a minute after a push that changes code, the Vercel bot comments a preview link on the PR. Previews sit behind a Vercel login, so an agent cannot open one: give the user the link and say what to check.
- **Hold back what must be read first.** Previews run with production secrets. A backend change that writes or deletes data, migrations and scheduled jobs included, stays uncommitted until the user has read the diff.
- **Start a local server only for what a preview cannot show**: a signed-in flow, a flow that writes data, backend debugging, a change held back from the PR, or the user asking for one.

## Agents Run Dev Servers on the Host, Not Docker

The compose environment (compose.yaml) exists for human development. When an agent does need a local server, it runs the app the host way:

- Main checkout: `make dev` (frontend 4200, backend 8080).
- Worktrees: the preview-worktree scripts in `.agents/skills/preview-worktree/`, which allocate a port slot (4201-4209) and run one preview per machine at a time.

compose.yaml hardcodes ports 4200/8080, so an agent-launched compose project collides with the developer's own running stack, and image builds burn minutes per worktree that the host method does not. Touch Docker only when the task is about the Docker setup itself or the user asks for it.

## Frontend Is Angular 18

Rules for `frontend/` (don't apply newer-Angular idioms):

- Always set `standalone: true` explicitly on components, directives, and pipes — implicit standalone starts in v19 and omitting it here breaks the build.
- `linkedSignal()`, `resource()`, `httpResource()`, and Signal Forms (`@angular/forms/signals`) do not exist in v18. Use `computed()`, `toSignal()`, and classic `HttpClient`/Reactive Forms instead.
- Writing to a signal inside `effect()` requires `{ allowSignalWrites: true }` in v18.
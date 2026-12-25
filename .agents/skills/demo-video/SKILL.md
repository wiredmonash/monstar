---
name: demo-video
description: Record a 10 to 30 second video of a UI change from a local preview, with red boxes and labels on the parts to look at, and post it on the pull request. Use when the user asks for a demo video, a recording or a visual walkthrough of a UI change or PR.
---

# Demo Video

Show what a pull request changes on screen, so reviewers don't have to run it. Films a local preview, because Vercel previews need a login and fork PRs don't get one.

## Before you record

- **Signed-in pages are out of scope.** Google sign-in fails on preview ports, and the script's browser is always signed out. If the change only shows when signed in, say so and stop. Do not work around it with cookies or a test account.
- **The video is public, for good.** Anyone can open it, and GitHub has no way to delete an upload. Keep names, emails and other account details out of the picture, and don't type any. Reviews show usernames, so pick a unit without reviews when you can.
- Previews share main dev's database, so don't submit forms for the sake of the video.

## Record

1. Start a preview of the branch with the `preview-worktree` skill, and run its `ensure-playwright.sh`. `ffmpeg` must be installed too.
2. Read the PR diff and pick one to three things to point at. Find a selector that matches exactly one element for each.
3. Write the steps to `<worktree>/.preview/demo/steps.py`:

```python
from record import record

with record("http://localhost:4201/list", "<worktree>/.preview/demo/demo.mp4") as (page, mark):
    mark(".tiles", "Faculties are tiles now, not a menu")
    page.click(".tile >> nth=5")
    mark(".tile >> nth=5", "The picked one gets a tick", seconds=5)
```

4. Run it:

```bash
PYTHONPATH=<this-skill-dir> ~/.venvs/playwright/bin/python <worktree>/.preview/demo/steps.py
```

`record` waits for the page to load before it starts filming. `mark` scrolls to the element and keeps the box on it for 4 seconds unless you pass `seconds`. Pass `width=390, height=844` to `record` for a change to the phone layout. Label what changed, in a few words.

## Check

The script prints the path of one frame per box. View every one with the Read tool: the box is on the right element, the label is readable and true, and no account details show. Fix the steps and record again until they are. The script fails when the video is not 10 to 30 seconds long or is over GitHub's 10 MB limit.

## Post

```bash
gh pr comment <number> --body "<one line: what changed and where>" --attach <worktree>/.preview/demo/demo.mp4
```

`--attach` needs `gh` 2.99 or newer and write access to the repo. Without write access, give the user the file and the line to drag into the PR themselves.

Then stop the preview with `preview-down.sh`. It deletes `.preview/`, video included, so post first.

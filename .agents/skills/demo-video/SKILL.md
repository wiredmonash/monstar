---
name: demo-video
description: Record a 10 to 30 second video of a UI change from a local preview, with red boxes and labels on the parts to look at, and post it on the pull request. Use when the user asks for a demo video, a recording or a visual walkthrough of a UI change or PR.
---

# Demo Video

Show what a pull request changes on screen, so reviewers don't have to run it. Films a local preview, because Vercel previews need a login and fork PRs don't get one.

## Before you record

- **Signed-in pages are out of scope.** Google sign-in fails on preview ports, and the script's browser is always signed out. If the change only shows when signed in, say so and stop. Do not work around it with cookies or a test account.
- **The video is public, for good.** Anyone can open it, and deleting the comment does not delete the file; only GitHub Support can. Keep names, emails and other account details out of the picture, and don't type any. Reviews show usernames, so pick a unit without reviews when you can.
- Previews share main dev's database, so don't submit forms for the sake of the video.

## Record

1. Read the PR diff and pick one to three things to point at. Read an outside contributor's diff for safety too, because the preview runs it with your `.env`.
2. Start a preview of the branch with the `preview-worktree` skill, and run its `ensure-playwright.sh`. You also need `ffmpeg`, and Playwright 1.59 or newer: if it is older, run `~/.venvs/playwright/bin/pip install -U playwright` and `ensure-playwright.sh` again.
3. Take a screenshot of the page and find a selector for each thing. It must match exactly one element, and the element must fit on the screen.
4. Write the steps to `<worktree>/.preview/demo/steps.py`, with the URL that `preview-up.sh` printed:

```python
from record import record

with record("<preview-url>/list", "<worktree>/.preview/demo/demo.mp4") as (page, mark):
    mark(".tiles", "Faculties are tiles now, not a menu")
    page.click(".tile >> nth=5")
    mark(".tile >> nth=5", "The picked one gets a tick", seconds=5)
```

5. Run it:

```bash
PYTHONPATH=<this-skill-dir> ~/.venvs/playwright/bin/python <worktree>/.preview/demo/steps.py
```

`record` waits for the page to load before it starts filming. `mark` scrolls to the element and keeps the box on it for 4 seconds unless you pass `seconds`; a video with one mark needs `seconds=8`. Loading is filmed when you open another page inside the block, so call `page.wait_for_load_state("networkidle")` before the next mark. Pass `width=390, height=844` to `record` for a change to the phone layout. Label what changed, in a few words.

## Check

The script prints the path of one frame per box. View every one with the Read tool: the box is on the right element, the label is readable and true and hides nothing that matters, and no account details show. Fix the steps and record again until they are. The script fails when the video is not 10 to 30 seconds long or is over GitHub's 10 MB limit.

## Post

```bash
gh pr comment <number> --body "<one line: what changed and where>" --attach <worktree>/.preview/demo/demo.mp4
```

`--attach` needs `gh` 2.99 or newer and write access to the repo. Without write access, copy the video out of the worktree and give the user its path and the line, to drag into the PR themselves.

Then stop the preview with `preview-down.sh`. It deletes `.preview/`, video included, so post or copy it first.

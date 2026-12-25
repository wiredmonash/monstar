---
name: demo-video
description: Record a short demo video of a UI change, with red boxes and labels on the parts to look at, and post it on the PR as a comment with a one-line explanation. Use only when the user asks for a demo video or a screen recording of a change.
---

# Demo Video

Record 10 to 30 seconds of a change in a headless browser, check the frames, then post the video on its PR.

## Choose what to show

- Pick the one flow that shows the change. If nothing moves (a colour, some spacing), post before and after screenshots instead: `--attach` takes images too.
- The repo is public, so anyone can watch the video. Keep real people's names, emails and profiles out of it.
- Only browse. Previews write to the shared database, so don't submit or delete anything.
- Skip signed-in pages: Google sign-in fails on preview ports.

## Record

Serve the branch with the `preview-worktree` skill. The recorder can't open Vercel previews, because they need a login.

Write the steps to `<worktree>/.preview/demo/steps.py`:

```python
from recorder import point_out, record

with record("http://localhost:4201/list", "demo.mp4") as page:
    search = page.get_by_placeholder("Search by unit code or name")
    point_out(search, "Search by code or name")
    search.fill("FIT2")
    page.wait_for_timeout(1000)
    point_out(page.get_by_role("heading", name="units", level=2), "The count follows the search")
```

`record` opens the URL, waits for the page to load, and films everything inside the block. Clicks show a mouse pointer and typing shows a caption. `point_out` holds a red box and label on one element for 2.5 seconds, so keep labels to a few words.

Find elements with `get_by_role` or `get_by_placeholder`. `get_by_text` also matches hidden menu items, which puts the red box in the wrong place.

Run it:

```bash
cd <worktree>/.preview/demo
PYTHONPATH=<this-skill-dir> ~/.venvs/playwright/bin/python -B steps.py
```

## Check, then post

Make a sheet with a frame from every 2 seconds and look at it. Fix the steps and record again until each red box sits on the right element and each label is readable.

```bash
ffmpeg -y -loglevel error -i demo.mp4 -vf "fps=1/2,scale=640:-1,tile=3x5" -frames:v 1 frames.png
```

Post the video with one sentence on what it shows:

```bash
gh pr comment <number> --body "<one sentence>" --attach demo.mp4
```

The link inside GitHub's player lasts 5 minutes. In a tab older than that, Firefox can say "No video with supported format and MIME type found". The video is fine: reload the page.

Give the user the comment link, then stop the preview. `preview-down.sh` deletes `.preview/`, recording included.

## Requirements

- Playwright 1.59 or newer. `ensure-playwright.sh` in `preview-worktree` installs it but won't upgrade an old copy. To upgrade, run `~/.venvs/playwright/bin/pip install -U playwright`, then that script again.
- `ffmpeg`. Without it the recorder stops after writing `demo.webm`, which GitHub also plays.
- `gh` 2.99 or newer, and push access to the repo.

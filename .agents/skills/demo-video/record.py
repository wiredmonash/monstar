"""Record a short video of a page, with red boxes and labels on what to look at.

Import `record` from a steps file; SKILL.md has an example. Needs Playwright
1.59+ and ffmpeg. Writes the video plus one frame per box to check it by.
"""
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import sync_playwright

MIN_SECONDS, MAX_SECONDS = 10, 30
MAX_MB = 10  # GitHub's video limit for repos on a free plan

# Follows the element on every frame, so the box stays on it while things move
SHOW_BOX = """(el, label) => {
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  const box = document.createElement('div');
  const tag = document.createElement('div');
  box.className = tag.className = 'demo-mark';
  const base = 'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;';
  const size = Math.max(16, Math.round(innerWidth / 58));
  box.style.cssText = base + 'border:4px solid #e00000;border-radius:6px';
  tag.style.cssText = base + `max-width:${innerWidth - 16}px;padding:6px 10px;border-radius:6px;` +
    `background:#c00000;color:#fff;font:700 ${size}px/1.3 sans-serif`;
  tag.textContent = label;
  document.documentElement.append(box, tag);
  const clamp = (n, max) => Math.max(8, Math.min(n, max));
  const follow = () => {
    if (!box.isConnected) return;
    const r = el.getBoundingClientRect();
    const left = Math.max(2, r.left - 6), right = Math.min(innerWidth - 2, r.right + 6);
    const top = Math.max(2, r.top - 6), bottom = Math.min(innerHeight - 2, r.bottom + 6);
    Object.assign(box.style, { left: left + 'px', top: top + 'px',
      width: right - left + 'px', height: bottom - top + 'px' });
    const fitsBelow = bottom + 8 + tag.offsetHeight <= innerHeight - 8;
    tag.style.left = clamp(left, innerWidth - tag.offsetWidth - 8) + 'px';
    tag.style.top = clamp(fitsBelow ? bottom + 8 : top - 8 - tag.offsetHeight,
      innerHeight - tag.offsetHeight - 8) + 'px';
    requestAnimationFrame(follow);
  };
  follow();
}"""
HIDE_BOX = "document.querySelectorAll('.demo-mark').forEach((el) => el.remove())"


def run(*command):
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout


@contextmanager
def record(url, out, width=1280, height=720):
    """Open url, then record until the block ends. Yields (page, mark)."""
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    raw = out.with_suffix(".webm")
    frames = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        # A new browser has no cookies, so nobody is signed in
        size = {"width": width, "height": height}
        page = browser.new_page(viewport=size)
        page.goto(url)
        page.wait_for_load_state("networkidle")
        # Without a size, Playwright shrinks the video to fit 800 x 800
        page.screencast.start(path=raw, size=size)
        started = time.monotonic()

        def mark(selector, label, seconds=4):
            """Box the one element that matches, with a label, for some seconds."""
            page.locator(selector).wait_for()
            element = page.locator(selector).element_handle()
            element.evaluate(SHOW_BOX, label)
            page.wait_for_timeout(seconds * 1000)
            if not element.is_visible():
                sys.exit(f"error: {selector} went away while its box was on screen")
            frames.append(time.monotonic() - started - 0.5)
            page.evaluate(HIDE_BOX)
            page.wait_for_timeout(500)

        page.wait_for_timeout(1000)
        yield page, mark
        page.wait_for_timeout(1000)
        page.screencast.stop()
        browser.close()

    # H.264 with yuv420p is what GitHub recommends and every browser plays
    run("ffmpeg", "-y", "-i", raw, "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-crf", "23", "-movflags", "+faststart", out)
    raw.unlink()
    for i, at in enumerate(frames, 1):
        shot = out.with_name(f"{out.stem}-{i}.png")
        run("ffmpeg", "-y", "-ss", f"{at:.2f}", "-i", out, "-frames:v", "1", shot)
        print(f"look at: {shot}")

    length = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration",
                       "-of", "csv=p=0", out))
    megabytes = out.stat().st_size / 1024 / 1024
    print(f"video:   {out} ({length:.1f} s, {megabytes:.1f} MB)")
    if not MIN_SECONDS <= length <= MAX_SECONDS:
        sys.exit(f"error: aim for {MIN_SECONDS} to {MAX_SECONDS} s; change the steps")
    if megabytes > MAX_MB:
        sys.exit(f"error: GitHub takes at most {MAX_MB} MB; record less or smaller")

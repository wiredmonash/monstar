"""Film a page and point at parts of it in red. SKILL.md shows how to use it.

Run this file on its own to check that labels stay inside the frame.
"""
import html
import subprocess
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import sync_playwright

SIZE = {"width": 1280, "height": 720}


@contextmanager
def record(url, out):
    """Open url signed out, film everything done inside the with block, save an mp4."""
    raw = Path(out).with_suffix(".webm")
    with sync_playwright() as p:
        page = p.chromium.launch().new_page(viewport=SIZE)
        page.set_default_timeout(120_000)  # a cold dev server can take over 30 s
        page.goto(url, wait_until="networkidle")
        page.screencast.start(path=raw, size=SIZE)
        page.screencast.show_actions(position="bottom-right")
        page.wait_for_timeout(1000)  # show the page before the first red box
        yield page
        page.wait_for_timeout(1500)  # hold the last frame
        page.screencast.stop()
    # GitHub recommends H.264, which Playwright can't write
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-c:v", "libx264",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
        check=True,
    )


def point_out(locator, text, ms=2500):
    """Show a red box and a label on one element."""
    locator.scroll_into_view_if_needed()
    # show_overlay returns once the duration is over
    locator.page.screencast.show_overlay(callout(locator.bounding_box(), text), duration=ms)


def callout(box, text):
    x, y, w, h = box["x"] - 6, box["y"] - 6, box["width"] + 12, box["height"] + 12
    width, height = SIZE["width"], SIZE["height"]
    # Below the element, or above when there is no room; lined up with its nearer side.
    side = f"left:{max(x, 8)}px" if x < width / 2 else f"right:{max(width - x - w, 8)}px"
    edge = f"top:{y + h + 8}px" if y + h + 70 < height else f"bottom:{min(height - y + 8, height - 70)}px"
    return (
        f'<div style="position:fixed;left:{x}px;top:{y}px;width:{w}px;height:{h}px;'
        f'box-sizing:border-box;border:4px solid #e00;border-radius:8px"></div>'
        f'<div style="position:fixed;{side};{edge};max-width:600px;padding:6px 12px;'
        f'border-radius:6px;background:#e00;color:#fff;font:600 18px sans-serif">{html.escape(text)}</div>'
    )


if __name__ == "__main__":
    with sync_playwright() as p:
        page = p.chromium.launch().new_page(viewport=SIZE)
        for x, y, w, h in [(0, 0, 40, 40), (1240, 0, 40, 40), (0, 680, 40, 40), (1240, 680, 40, 40),
                           (600, 340, 80, 40), (0, 0, 1280, 720), (-50, -50, 2000, 2000)]:
            page.set_content(callout({"x": x, "y": y, "width": w, "height": h}, "two lines " * 10))
            b = page.locator("div").last.bounding_box()
            assert b["x"] >= 0 and b["x"] + b["width"] <= SIZE["width"], (x, y, w, h, b)
            assert b["y"] >= 0 and b["y"] + b["height"] <= SIZE["height"], (x, y, w, h, b)
    print("ok")

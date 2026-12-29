const EDGE = 80;

let heldAt: number | null = null;

export const isFolding = () =>
  document.querySelector('article .ng-animating') !== null;

const isGrowing = () =>
  !!document.querySelector('section.score')?.getAnimations().length;

export function holdStill(
  element?: Element | null,
  folding = false,
  card: () => Element | undefined = () => undefined
) {
  const top = element?.getBoundingClientRect().top ?? 0;
  return function hold(frame?: number) {
    if (!element?.isConnected) return;
    const scrolledAway =
      heldAt !== null && Math.abs(window.scrollY - heldAt) > 1;
    if (frame && !folding && scrolledAway) return;
    let moved = element.getBoundingClientRect().top - top;
    const box = card()?.getBoundingClientRect();
    const view = window.visualViewport;
    if (box && view) {
      const below = box.bottom + EDGE - view.offsetTop - view.height;
      moved = Math.max(moved, Math.min(below, box.top - EDGE));
    }
    const goal = window.scrollY + moved;
    if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
    heldAt = Math.abs(window.scrollY - goal) > 1 ? null : window.scrollY;
    if ((folding && (!frame || isFolding())) || isGrowing())
      requestAnimationFrame(hold);
  };
}

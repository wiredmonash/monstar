const EDGE = 80;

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
    let moved = element.getBoundingClientRect().top - top;
    const box = card()?.getBoundingClientRect();
    const view = window.visualViewport;
    if (box && view) {
      const below = box.bottom + EDGE - view.offsetTop - view.height;
      moved = Math.max(moved, Math.min(below, box.top - EDGE));
    }
    if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
    if ((folding && (!frame || isFolding())) || isGrowing())
      requestAnimationFrame(hold);
  };
}

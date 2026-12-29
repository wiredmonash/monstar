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
  const place = () => element!.getBoundingClientRect().top;
  const top = element ? place() : 0;
  return function hold(frame?: number) {
    if (!element?.isConnected) return;
    let moved = place() - top;
    const box = card()?.getBoundingClientRect();
    if (box) {
      const { offsetTop, height } = window.visualViewport!;
      const below = box.bottom + EDGE - offsetTop - height;
      moved = Math.max(moved, Math.min(below, box.top - EDGE));
    }
    if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
    if ((folding && (!frame || isFolding())) || isGrowing())
      requestAnimationFrame(hold);
  };
}

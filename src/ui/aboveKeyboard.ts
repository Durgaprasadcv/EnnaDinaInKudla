/** The phone keyboard covers the bottom of the page without resizing it: keep a panel fixed to the bottom above it. */
export function keepAboveKeyboard(panel: HTMLElement): void {
  const view = window.visualViewport;
  const lift = (): void => {
    const covered = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
    panel.style.bottom = covered > 0 ? `${covered + 8}px` : '';
  };
  view?.addEventListener('resize', lift);
  view?.addEventListener('scroll', lift);
}

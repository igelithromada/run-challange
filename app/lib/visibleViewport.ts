/** Keep an overlay in the actual visible rectangle (CSS pixels), not the layout
 * viewport. Pinch zoom changes both dimensions and offsets without necessarily
 * resizing the layout viewport. Each open overlay owns its own subscription. */
export function bindVisibleViewport(element: HTMLElement, prefix = "overlay"): () => void {
  const viewport = window.visualViewport;
  const fit = () => {
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    const zoomed = (viewport?.scale ?? 1) > 1.01;
    const values = { width, height, top: viewport?.offsetTop ?? 0, left: viewport?.offsetLeft ?? 0 };
    for (const [key, value] of Object.entries(values)) {
      element.style.setProperty(`--${prefix}-${key}`, `${value}px`);
    }
    element.toggleAttribute("data-viewport-zoomed", zoomed);
    element.toggleAttribute("data-viewport-narrow", zoomed && width < 310);
    element.toggleAttribute("data-viewport-tiny", zoomed && width < 220);
    element.toggleAttribute("data-viewport-short", zoomed && height < 430);
  };
  fit();
  window.addEventListener("resize", fit);
  viewport?.addEventListener("resize", fit);
  viewport?.addEventListener("scroll", fit);
  return () => {
    window.removeEventListener("resize", fit);
    viewport?.removeEventListener("resize", fit);
    viewport?.removeEventListener("scroll", fit);
  };
}

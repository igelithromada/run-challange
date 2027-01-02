/** At normal scale, fit overlays to browser chrome and the software keyboard.
 * During pinch zoom keep their original layout rectangle. The browser moves
 * its visual viewport over that rectangle exactly as it does on a normal page.
 * In particular, never resize or move a dialog to follow the magnified view. */
export function bindVisibleViewport(element: HTMLElement, prefix = "overlay"): () => void {
  const viewport = window.visualViewport;
  let layoutWidth = window.innerWidth;
  let layoutHeight = window.innerHeight;
  let rectangle = { width: layoutWidth, height: layoutHeight, top: 0, left: 0 };
  const fit = () => {
    const zoomed = (viewport?.scale ?? 1) > 1.001;
    const resized = layoutWidth !== window.innerWidth || layoutHeight !== window.innerHeight;
    layoutWidth = window.innerWidth;
    layoutHeight = window.innerHeight;
    if (!zoomed) {
      rectangle = {
        width: viewport?.width ?? layoutWidth,
        height: viewport?.height ?? layoutHeight,
        top: viewport?.offsetTop ?? 0,
        left: viewport?.offsetLeft ?? 0,
      };
    } else if (resized) {
      // Orientation/layout-size changes still need normal responsive geometry.
      // The visual offset and zoomed dimensions must not affect that layout.
      rectangle = { width: layoutWidth, height: layoutHeight, top: 0, left: 0 };
    }
    for (const [key, value] of Object.entries(rectangle)) {
      const property = `--${prefix}-${key}`;
      const next = `${value}px`;
      if (element.style.getPropertyValue(property) !== next) element.style.setProperty(property, next);
    }
    element.toggleAttribute("data-viewport-zoomed", zoomed);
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

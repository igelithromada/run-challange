/** Match the visible part of the window, including mobile browser bars and zoom. */
export function bindSidebarViewport(overlay: HTMLElement): () => void {
  const viewport = window.visualViewport;
  const resize = () => {
    overlay.style.setProperty("--sidebar-viewport-height", `${viewport?.height ?? window.innerHeight}px`);
    overlay.style.setProperty("--sidebar-viewport-width", `${viewport?.width ?? window.innerWidth}px`);
    overlay.style.setProperty("--sidebar-viewport-top", `${viewport?.offsetTop ?? 0}px`);
    overlay.style.setProperty("--sidebar-viewport-left", `${viewport?.offsetLeft ?? 0}px`);
  };
  resize();
  window.addEventListener("resize", resize);
  viewport?.addEventListener("resize", resize);
  viewport?.addEventListener("scroll", resize);
  return () => {
    window.removeEventListener("resize", resize);
    viewport?.removeEventListener("resize", resize);
    viewport?.removeEventListener("scroll", resize);
  };
}

/** Fit every navigation tile to the tallest real label at the current font size. */
export function measureSidebarTiles(root: HTMLElement) {
  let tallest = 0;
  for (const tile of Array.from(root.querySelectorAll<HTMLButtonElement>(".site-sidebar-grid > .site-sidebar-item"))) {
    const label = tile.querySelector<HTMLElement>(":scope > .sidebar-item-label");
    const icon = tile.querySelector<HTMLElement>(":scope > svg, :scope > .sidebar-weather-symbol");
    if (!label) continue;
    const style = getComputedStyle(tile);
    const px = (value: string) => parseFloat(value) || 0;
    const height = label.scrollHeight + (icon?.getBoundingClientRect().height || 22)
      + px(style.rowGap) + px(style.paddingTop) + px(style.paddingBottom)
      + px(style.borderTopWidth) + px(style.borderBottomWidth);
    tallest = Math.max(tallest, Math.ceil(height) + 4);
  }
  const next = `${tallest}px`;
  if (root.style.getPropertyValue("--sidebar-measured-height") !== next) root.style.setProperty("--sidebar-measured-height", next);
}

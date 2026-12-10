let activeLocks = 0;
let originalOverflow = "";

/** Keep the page locked until the last overlay closes, regardless of closing order. */
export function lockOverlayScroll(): () => void {
  if (activeLocks === 0) originalOverflow = document.body.style.overflow;
  activeLocks++;
  document.body.style.overflow = "hidden";
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLocks--;
    if (activeLocks === 0) document.body.style.overflow = originalOverflow;
  };
}

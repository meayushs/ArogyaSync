/** Capture the initiating control before asynchronous work; invoke only after confirmed success. */
export function captureConfirmation() {
  if (typeof document === "undefined") return () => {};
  const active = document.activeElement;
  const target = active instanceof HTMLElement
    ? active.closest<HTMLElement>("button, .surface, form")
    : null;
  return () => {
    if (!target?.isConnected || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A single pseudo-element ring; restarting does not force synchronous layout.
    target.removeAttribute("data-confirmed");
    requestAnimationFrame(() => {
      if (!target.isConnected) return;
      target.setAttribute("data-confirmed", "true");
      target.addEventListener("animationend", () => target.removeAttribute("data-confirmed"), { once: true });
    });
    if (window.matchMedia("(pointer: coarse)").matches) {
      try { navigator.vibrate?.(12); } catch { /* Optional tactile feedback must never interrupt a save. */ }
    }
  };
}
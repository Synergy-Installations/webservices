/** How far a finger has to pull, and when it counts as pulling at all. */
const FAR_ENOUGH = 90;
const BEGINS_AT = 12;

/** Anything between the finger and the page that is scrolled down itself? */
function isInsideScrolled(from: Element | null): boolean {
  for (let at = from; at && at !== document.body; at = at.parentElement) {
    if (at.scrollTop > 0) return true;
  }
  return false;
}

/** A dialog in front, or something that stays where it is on the screen. */
function isInFront(from: Element | null): boolean {
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return true;
  for (let at = from; at && at !== document.body; at = at.parentElement) {
    if (["fixed", "sticky"].includes(getComputedStyle(at).position)) {
      return true;
    }
  }
  return false;
}

/**
 * Pulling the page down at its top loads it again, as phones do it in their
 * own apps. Not while something was typed that would be lost, not in a dialog
 * and not inside a list that scrolls by itself. `show` gets how far the pull
 * is, from 0 to 1.
 */
export function pullToRefresh(show: (progress: number) => void): () => void {
  const typed = new Set<Element>();
  const hasOpenEntry = () =>
    Array.from(typed).some(
      (field) => field.isConnected && !!(field as HTMLInputElement).value
    );

  let start: { x: number; y: number } | null = null;
  let progress = 0;
  const set = (next: number) => {
    if (next !== progress) show((progress = next));
  };

  const onInput = ({ target }: Event) => {
    if (target instanceof Element) typed.add(target);
  };
  const onStart = ({ touches, target }: TouchEvent) => {
    start = null;
    const from = target instanceof Element ? target : null;
    const isPossible =
      touches.length === 1 &&
      window.scrollY <= 0 &&
      !isInsideScrolled(from) &&
      !isInFront(from) &&
      !hasOpenEntry();
    if (isPossible) start = { x: touches[0].clientX, y: touches[0].clientY };
  };
  const onMove = ({ touches }: TouchEvent) => {
    if (!start) return;
    const down = touches[0].clientY - start.y;
    const across = Math.abs(touches[0].clientX - start.x);
    if (touches.length > 1 || window.scrollY > 0 || across > Math.abs(down)) {
      start = null;
      set(0);
      return;
    }
    set(Math.max(0, Math.min(1, (down - BEGINS_AT) / FAR_ENOUGH)));
  };
  const onEnd = () => {
    const isFar = !!start && progress === 1;
    start = null;
    if (isFar) location.reload();
    else set(0);
  };
  const onCancel = () => {
    start = null;
    set(0);
  };

  const options = { passive: true } as const;
  document.addEventListener("input", onInput, options);
  document.addEventListener("touchstart", onStart, options);
  document.addEventListener("touchmove", onMove, options);
  document.addEventListener("touchend", onEnd, options);
  document.addEventListener("touchcancel", onCancel, options);
  return () => {
    document.removeEventListener("input", onInput);
    document.removeEventListener("touchstart", onStart);
    document.removeEventListener("touchmove", onMove);
    document.removeEventListener("touchend", onEnd);
    document.removeEventListener("touchcancel", onCancel);
  };
}

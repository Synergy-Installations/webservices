/** Finds the places of the „Rundgang“ on the open page. Browser only. */

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const isSeen = (element: HTMLElement): boolean => {
  const { width, height } = element.getBoundingClientRect();
  return (
    width > 0 &&
    height > 0 &&
    // The menu at the side is there all the time, but not to be seen.
    getComputedStyle(element).visibility !== "hidden"
  );
};

const placesNamed = (name: string): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`));

/** The first name whose place can be seen now. */
export const findPlace = (names: readonly string[]): HTMLElement | null =>
  names.flatMap(placesNamed).find(isSeen) ?? null;

/** Was it this place that somebody pressed? */
export const isPlace = (target: EventTarget | null, name: string): boolean =>
  target instanceof Element && !!target.closest(`[data-tour="${name}"]`);

export const boxOf = (element: HTMLElement): Box => {
  const { top, left, width, height } = element.getBoundingClientRect();
  return { top, left, width, height };
};

export const isSameBox = (a: Box | null, b: Box | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.top === b.top &&
    a.left === b.left &&
    a.width === b.width &&
    a.height === b.height);

/** The panel gives way to what it is about: a place far down moves it up. */
export const isFarDown = (box: Box | null, windowHeight: number): boolean =>
  !!box &&
  box.top + Math.min(box.height, windowHeight / 2) / 2 > windowHeight / 2;

/** Whoever wants less motion gets none. */
export const scrollTo = (element: HTMLElement): void => {
  const { top, bottom, left, right } = element.getBoundingClientRect();
  // Below the header and above the lower edge it is in sight already. The
  // tabs of a project can stand beside the page on a phone.
  if (
    top >= 64 &&
    bottom <= window.innerHeight - 16 &&
    left >= 0 &&
    right <= window.innerWidth
  ) {
    return;
  }
  const isCalm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({
    block: "center",
    inline: "nearest",
    behavior: isCalm ? "auto" : "smooth",
  });
};

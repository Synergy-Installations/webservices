import { useEffect, useRef, useState } from "react";
import { type Box, boxOf, findPlace, isSameBox, scrollTo } from "./places";

/** How often the page is looked through; it changes while it loads. */
const LOOK_MS = 300;
/** Longer than this, and the place is not coming. */
const PATIENCE_MS = 4_000;

/**
 * Where a place is on the page, as long as it can be seen. Brings it into
 * view once. `isMissing`: it has not turned up, so nobody should wait for it.
 */
export function usePlace(names: readonly string[] | undefined): {
  box: Box | null;
  /** In a menu that is open above the page. */
  isInMenu: boolean;
  isMissing: boolean;
  /** For the keyboard: goes to the place itself. */
  jump: () => void;
} {
  const [box, setBox] = useState<Box | null>(null);
  const [isInMenu, setIsInMenu] = useState(false);
  const [isMissing, setIsMissing] = useState(false);
  const element = useRef<HTMLElement | null>(null);
  const wanted = names?.join() ?? "";

  useEffect(() => {
    setBox(null);
    setIsMissing(false);
    if (!wanted) return;
    const list = wanted.split(",");
    const since = Date.now();
    let shown: HTMLElement | null = null;
    const look = () => {
      const found = findPlace(list);
      element.current = found;
      // The entry of a menu that has just been opened comes before its button.
      if (found && found !== shown) scrollTo(found);
      shown = found;
      const next = found && boxOf(found);
      setIsInMenu(!!found?.closest('[role="menu"]'));
      setBox((current) => (isSameBox(current, next) ? current : next));
      setIsMissing(!found && Date.now() - since > PATIENCE_MS);
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    window.addEventListener("scroll", look, { capture: true, passive: true });
    window.addEventListener("resize", look);
    return () => {
      clearInterval(timer);
      window.removeEventListener("scroll", look, { capture: true });
      window.removeEventListener("resize", look);
    };
  }, [wanted]);

  const jump = () => {
    const place = element.current;
    if (!place) return;
    const target =
      place.querySelector<HTMLElement>(
        "a[href], button:not([disabled]), input, textarea, select"
      ) ?? place;
    const isItself = place.matches("a[href], button, input, textarea, select");
    (isItself ? place : target).focus();
  };
  return { box, isInMenu, isMissing, jump };
}

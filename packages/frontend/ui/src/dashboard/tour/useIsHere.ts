import { useCallback, useEffect, useState } from "react";

const KEY = "synergie.tour.here";

/**
 * Does the „Rundgang“ go on in this tab? Opened anew, for example from a
 * mail, a page is not taken over by it: there it is only offered.
 */
export function useIsHere(): [boolean, (isHere: boolean) => void] {
  const [isHere, setIsHere] = useState(false);
  useEffect(() => {
    try {
      setIsHere(window.sessionStorage.getItem(KEY) === "1");
    } catch {
      // Storage is blocked: then it ends with the page.
    }
  }, []);
  const change = useCallback((next: boolean) => {
    setIsHere(next);
    try {
      if (next) window.sessionStorage.setItem(KEY, "1");
      else window.sessionStorage.removeItem(KEY);
    } catch {
      // As above.
    }
  }, []);
  return [isHere, change];
}

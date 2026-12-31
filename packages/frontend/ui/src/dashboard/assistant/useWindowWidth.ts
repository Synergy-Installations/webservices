import { useEffect, useState } from "react";

/** Is the window at least this wide? False until the browser has said so. */
export function useIsWide(px: number): boolean {
  const [isWide, setIsWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${px}px)`);
    const read = () => setIsWide(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, [px]);
  return isWide;
}

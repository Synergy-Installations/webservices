import { useEffect, useRef, useState } from "react";

/** How often an open conversation asks for new messages. */
export const MESSAGES_POLL_MS = 25_000;
/** How often the dots for unread messages are updated. */
export const UNREAD_POLL_MS = 60_000;

/**
 * Is the browser tab on the screen? For `pollingInterval`: a tab in the
 * background asks for nothing. `onReturn` runs when somebody comes back to it.
 */
export function usePageVisible(onReturn?: () => void): boolean {
  const [isVisible, setIsVisible] = useState(true);
  const latest = useRef(onReturn);
  latest.current = onReturn;
  useEffect(() => {
    const read = () => document.visibilityState === "visible";
    setIsVisible(read());
    const update = () => {
      setIsVisible(read());
      if (read()) latest.current?.();
    };
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return isVisible;
}

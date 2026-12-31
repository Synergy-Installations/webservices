import { useEffect, useState } from "react";
import { useGetNewsQuery } from "@com.synergy/frontend-backend-dashboard/api/help";
import { useHelp } from "./useHelp";

const KEY = "hilfe.neues";
const CHANGED = "hilfe-neues-gelesen";

const read = (): string => {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

/** The person has the list open: nothing in it is new any more. */
export function noteNewsSeen(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // Not allowed in this browser: then the dot stays.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Whether „Was ist neu“ has something this browser did not show yet. */
export function useHasUnseenNews(): boolean {
  const { hasNews } = useHelp();
  const { data } = useGetNewsQuery(undefined, { skip: !hasNews });
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setSeen(read());
    update();
    window.addEventListener(CHANGED, update);
    return () => window.removeEventListener(CHANGED, update);
  }, []);
  const newest = data?.data[0]?.id;
  return hasNews && seen !== null && !!newest && newest !== seen;
}

import { useEffect, useRef } from "react";
import { api } from "@com.synergy/frontend-backend-dashboard/api/api";
import { useMakeAppStore } from "@com.synergy/frontend-backend-dashboard/hooks";
import {
  isPage,
  type TourGoal,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import { isPlace } from "./places";

interface StoredMutation {
  status?: string;
  endpointName?: string;
  startedTimeStamp?: number;
}

/** Was one of these saved since then? Reads what the pages have sent. */
export const wasSaved = (
  mutations: Record<string, StoredMutation | undefined>,
  names: readonly string[],
  since: number
): boolean =>
  Object.values(mutations).some(
    (entry) =>
      entry?.status === "fulfilled" &&
      names.includes(entry.endpointName ?? "") &&
      (entry.startedTimeStamp ?? 0) >= since
  );

/**
 * Waits until the step is really done: a page is open, a place was pressed,
 * something was saved. What happens in the window of the assistant says so
 * itself (ExerciseStrip). Calls back once per `stepKey`.
 */
export function useGoal({
  stepKey,
  goal,
  page,
  place,
  path,
  onDone,
}: {
  /** Null: there is no step now, or it is not for here. */
  stepKey: string | null;
  goal: TourGoal | undefined;
  /** The page to open, filled in. */
  page: string | null;
  /** The place to press. */
  place: string | null;
  path: string;
  onDone: () => void;
}): void {
  const doneFor = useRef<string | null>(null);
  const latest = useRef(onDone);
  useEffect(() => {
    latest.current = onDone;
  });
  const finish = useRef((key: string) => {
    if (doneFor.current === key) return;
    doneFor.current = key;
    latest.current();
  }).current;

  // One step back (another device) makes it possible again.
  useEffect(() => {
    if (doneFor.current !== stepKey) doneFor.current = null;
  }, [stepKey]);

  const kind = stepKey ? goal?.by : undefined;
  useEffect(() => {
    if (stepKey && kind === "open" && page && isPage(path, page)) {
      finish(stepKey);
    }
  }, [finish, kind, page, path, stepKey]);

  useEffect(() => {
    if (!stepKey || kind !== "press" || !place) return;
    const onClick = ({ target }: MouseEvent) => {
      if (isPlace(target, place)) finish(stepKey);
    };
    // Before the page does anything with it: the place may be gone then.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [finish, kind, place, stepKey]);

  const store = useMakeAppStore();
  const names = goal?.by === "save" ? goal.what.join() : "";
  useEffect(() => {
    if (!stepKey || kind !== "save") return;
    const since = Date.now();
    const look = () => {
      const { mutations } = store.getState()[api.reducerPath];
      if (wasSaved(mutations, names.split(","), since)) finish(stepKey);
    };
    return store.subscribe(look);
  }, [finish, kind, names, stepKey, store]);
}

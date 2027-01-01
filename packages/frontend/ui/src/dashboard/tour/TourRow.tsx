"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { useT } from "../shared/language/useT";
import { useTour } from "./context";
import { goOn } from "./progress";

/** The first point of „So geht’s los“: one guide, not two. */
export const TourRow = ({ className }: { className: string }) => {
  const t = useT();
  const { tour, act, isBusy, isRunning } = useTour();
  if (!tour?.chapters.length) return null;
  const isDone = tour.state.wasFinished;
  const next = goOn(tour.state);
  return (
    <li>
      <button
        type="button"
        disabled={isBusy || isRunning}
        onClick={() => void act({ do: next.do })}
        className={`${className} w-full text-left`}
      >
        {isDone ? (
          <CheckCircle2
            className="h-5 w-5 shrink-0 text-green-700"
            aria-label={t("Erledigt:")}
          />
        ) : (
          <Circle
            className="h-5 w-5 shrink-0 text-gray-400"
            aria-label={t("Offen:")}
          />
        )}
        <span
          className={isDone ? "text-gray-600" : "font-medium text-gray-900"}
        >
          {t(
            next.do === "resume"
              ? "Rundgang fortsetzen"
              : "Rundgang durch das Dashboard machen"
          )}
        </span>
      </button>
    </li>
  );
};

export default TourRow;

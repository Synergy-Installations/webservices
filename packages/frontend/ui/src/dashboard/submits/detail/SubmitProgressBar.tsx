import { Check } from "lucide-react";
import { STEP_PHASES } from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import { progressLabel, SubmitProgress } from "./submitProgress";
import { useT } from "../../shared/language/useT";

const segment = (state: "done" | "current" | "open"): string =>
  state === "done"
    ? "bg-synergy-light-blue"
    : state === "current"
      ? "bg-cyan-700"
      : "bg-gray-200";

const stateAt = (index: number, current: number, isDone: boolean) =>
  index < current || (isDone && index === current)
    ? "done"
    : index === current
      ? "current"
      : "open";

/**
 * How far the Anfrage is: one sentence and a bar, like the tracking of a
 * parcel. Who sees every step gets "Schritt 3 von 9" with the step before
 * and after it; everyone else the five parts of the work. The sentence says
 * it all, so the bar is hidden from screen readers.
 */
export const SubmitProgressBar = ({
  progress,
  compact = false,
}: {
  progress: SubmitProgress;
  /** Phone: only the sentence and the bar. */
  compact?: boolean;
}) => {
  const t = useT();
  const { position, total, previous, next, phase, isDone } = progress;
  const isCounted = position !== null && total !== null;

  return (
    <div>
      <p className="text-sm font-semibold text-gray-900 sm:text-base">
        {t(progressLabel(progress))}
      </p>
      {isCounted && (
        <>
          <div className="mt-2 flex gap-1" aria-hidden="true">
            {Array.from({ length: total }).map((_, index) => (
              <span
                key={index}
                className={`h-2 min-w-0 flex-1 rounded-full ${segment(
                  stateAt(index, position - 1, isDone)
                )}`}
              />
            ))}
          </div>
          {(previous || next) && (
            <div
              className={`mt-1.5 justify-between gap-4 text-sm text-gray-600 ${
                compact ? "hidden md:flex" : "flex"
              }`}
            >
              <span className="flex min-w-0 items-center gap-1">
                {previous && (
                  <>
                    <Check
                      className="h-4 w-4 shrink-0 text-cyan-700"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {t(`Erledigt: ${previous}`)}
                    </span>
                  </>
                )}
              </span>
              {next && (
                <span className="min-w-0 truncate text-right">
                  {t(`Danach: ${next}`)}
                </span>
              )}
            </div>
          )}
        </>
      )}
      {!isCounted && phase !== null && (
        <ol
          className="mt-2 grid grid-cols-5 gap-1"
          aria-label={t("Abschnitte des Projekts")}
        >
          {STEP_PHASES.map((name, index) => {
            const state = stateAt(index, phase, isDone);
            return (
              <li
                key={name}
                aria-current={index === phase ? "step" : undefined}
                className={`min-w-0 text-xs sm:text-sm ${
                  index === phase
                    ? "font-semibold text-gray-900"
                    : "text-gray-600"
                } ${compact ? "max-md:text-[0]" : ""}`}
              >
                <span
                  className={`mb-1 block h-2 rounded-full ${segment(state)}`}
                  aria-hidden="true"
                />
                {t(name)}
                {state === "done" && (
                  <span className="sr-only">{t(", erledigt")}</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

export default SubmitProgressBar;

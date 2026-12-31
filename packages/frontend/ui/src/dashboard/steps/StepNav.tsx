"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { StepMark } from "./StepMark";
import { STEP_STATE_LABELS, stepNeighbours, stepStates } from "./stepStates";
import { useStepsPage } from "./useStepsPage";
import { useT } from "../shared/language/useT";

interface Params {
  id: string;
  stepId: string;
}

const hrefOf = (submitId: string, step: { _id?: unknown }) =>
  `/dashboard/submits/${submitId}/steps/${String(step._id)}/general`;

/** The other steps at the side of a step's page: symbol and name, no more. */
export const StepSideList = ({ params }: { params: Params }) => {
  const t = useT();
  const { steps, currentStepId } = useStepsPage(params.id);
  if (!steps.length) return null;
  const states = stepStates(steps, currentStepId);
  return (
    <nav aria-label={t("Alle Schritte dieser Anfrage")}>
      <ul className="space-y-0.5">
        {steps.map((step, index) => {
          const state = states[index];
          const isOpen = String(step._id) === params.stepId;
          return (
            <li key={String(step._id)}>
              <Link
                href={hrefOf(params.id, step)}
                aria-current={isOpen ? "page" : undefined}
                className={`flex min-h-[44px] items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors ${focusRing} ${
                  isOpen
                    ? "bg-white font-semibold text-gray-900 shadow-sm ring-1 ring-gray-200"
                    : "text-gray-700 hover:bg-white hover:text-gray-900"
                }`}
              >
                <StepMark state={state} size="sm" />
                <span className="min-w-0 break-words">{step.title}</span>
                {state && (
                  <span className="sr-only">
                    , {t(STEP_STATE_LABELS[state])}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

/** At the end of a step's page: to the step before and after it. */
export const StepPrevNext = ({ params }: { params: Params }) => {
  const t = useT();
  const { steps } = useStepsPage(params.id);
  const { previous, next } = stepNeighbours<any>(steps, params.stepId);
  if (!previous && !next) return null;
  const classes = buttonClasses(
    "secondary",
    "h-auto min-w-0 flex-col !gap-0.5 sm:max-w-[48%]"
  );
  return (
    <nav
      aria-label={t("Vorheriger und nächster Schritt")}
      className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-between"
    >
      {previous ? (
        <Link
          href={hrefOf(params.id, previous)}
          className={`${classes} !items-start text-left`}
        >
          <span className="flex items-center gap-1 text-xs font-normal text-gray-600">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {t("Vorheriger Schritt")}
          </span>
          <span className="break-words pl-5">{previous.title}</span>
        </Link>
      ) : (
        <span className="hidden sm:block" />
      )}
      {next && (
        <Link
          href={hrefOf(params.id, next)}
          className={`${classes} !items-end text-right`}
        >
          <span className="flex items-center gap-1 text-xs font-normal text-gray-600">
            {t("Nächster Schritt")}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="break-words pr-5">{next.title}</span>
        </Link>
      )}
    </nav>
  );
};

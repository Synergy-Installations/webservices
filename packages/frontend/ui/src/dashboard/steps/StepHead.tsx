"use client";

import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronLeft } from "lucide-react";
import { TeamName } from "../companies/TeamName";
import { focusRing } from "../shared/page/classes";
import { StatusBadge, StatusTone } from "../shared/page/StatusBadge";
import { StepDeleteQuestion } from "./StepDeleteQuestion";
import { StepMenu } from "./StepMenu";
import { stepParticipants } from "./stepParticipants";
import { STEP_STATE_LABELS, StepState, stepStates } from "./stepStates";
import { StepPlan } from "./tasks/StepPlan";
import {
  useDeleteStep,
  useMoveStep,
  useSetCurrentStep,
  useStepsPage,
} from "./useStepsPage";
import { useStepTexts } from "./useStepTexts";
import { useT } from "../shared/language/useT";

const TONES: Record<StepState, StatusTone> = {
  done: "success",
  current: "info",
  open: "neutral",
};

/**
 * Top of the page of one step: the way back, its name, where it stands, what
 * happens in it and who does it. `compact` leaves the explanations out, for
 * the messages, which need the room.
 */
export const StepHead = ({
  params: { id: submitId, stepId },
  compact = false,
}: {
  params: { id: string; stepId: string };
  compact?: boolean;
}) => {
  const t = useT();
  const router = useRouter();
  const {
    steps,
    currentStepId,
    people,
    isCustomer,
    maySetStep,
    mayMoveSteps,
    mayDeleteStep,
  } = useStepsPage(submitId);
  const { textOf } = useStepTexts();
  const change = useSetCurrentStep(submitId);
  const removal = useDeleteStep(submitId, () =>
    router.push(`/dashboard/submits/${submitId}/steps`)
  );
  const move = useMoveStep(submitId, steps);
  const { data } = useGetStepQuery({ submitId, stepId });

  const index = steps.findIndex((step) => String(step._id) === stepId);
  const step: any = (data as any)?.data?.step ?? steps[index];
  const state = stepStates(steps, currentStepId)[index] ?? null;
  const title = String(step?.title ?? "").trim();
  const text = textOf(title);
  const message = String(step?.status?.message ?? "").trim();
  const mayDelete = !!step && mayDeleteStep(step);
  const names = stepParticipants(step?.members, people)
    .map((person) => person.full)
    .join(", ");

  return (
    <div>
      <Link
        href={`/dashboard/submits/${submitId}/steps`}
        className={`-ml-1 inline-flex min-h-[44px] items-center gap-0.5 rounded px-1 text-sm font-medium text-cyan-700 hover:text-cyan-900 hover:underline ${focusRing}`}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        {t("Alle Schritte")}
      </Link>

      {title ? (
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 pt-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2
                className={`min-w-0 break-words font-bold text-gray-900 ${
                  compact ? "text-lg" : "text-xl sm:text-2xl"
                }`}
              >
                {title}
              </h2>
              {state && (
                <StatusBadge tone={TONES[state]}>
                  {t(STEP_STATE_LABELS[state])}
                </StatusBadge>
              )}
            </div>
          </div>
          <StepMenu
            stepId={stepId}
            title={title}
            isCurrent={state === "current"}
            change={maySetStep ? change : null}
            move={mayMoveSteps ? move : null}
            canMoveUp={index > 0}
            canMoveDown={index >= 0 && index < steps.length - 1}
            onDelete={
              mayDelete
                ? () =>
                    removal.ask({
                      stepId,
                      title,
                      isCurrent: state === "current",
                    })
                : null
            }
            isDeleting={removal.isDeleting}
          />
        </div>
      ) : (
        <div
          className="my-2 h-7 w-48 animate-pulse rounded bg-gray-200"
          aria-hidden="true"
        />
      )}

      <StepDeleteQuestion removal={removal} />
      {change.failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t("Das hat nicht geklappt. Bitte noch einmal versuchen.")}
        </p>
      )}
      {(removal.error || move.error) && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(removal.error || move.error)}
        </p>
      )}

      {!compact && title && (
        <>
          {text.meaning && (
            <p className="mt-1 text-gray-700">{t(text.meaning)}</p>
          )}
          {message && <p className="mt-1 text-gray-700">{message}</p>}
          {(isCustomer || names) && (
            <dl className="mt-3 space-y-2 text-sm">
              {isCustomer && state === "current" && (
                <div>
                  <dt className="font-semibold text-gray-900">
                    {t("Muss ich etwas tun?")}
                  </dt>
                  <dd className="text-base text-gray-700">{text.customer}</dd>
                </div>
              )}
              <div>
                <dt className="font-semibold text-gray-900">
                  {t(isCustomer ? "Wer kümmert sich darum?" : "Wer ist dabei?")}
                </dt>
                <dd className="text-base text-gray-700">
                  {isCustomer ? <TeamName /> : names}
                </dd>
              </div>
            </dl>
          )}
          <StepPlan submitId={submitId} step={step} isDone={state === "done"} />
        </>
      )}
    </div>
  );
};

export default StepHead;

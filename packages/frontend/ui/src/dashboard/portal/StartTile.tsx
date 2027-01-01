"use client";

import { CheckCircle2, Circle, Rocket } from "lucide-react";
import { useState } from "react";
import {
  useDismissStartMutation,
  useGetStartQuery,
  useMakeSampleMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companyStart";
import {
  isStartOver,
  startSteps,
} from "@com.synergy/frontend-backend-dashboard/portal/startSteps";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { useIsApp } from "../billing/inApp";
import { ActionButton, ProblemText } from "../offers/fields";
import { settingsProblem } from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { useTour } from "../tour/context";
import { TourRow } from "../tour/TourRow";

const rowClasses = `flex min-h-[44px] items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50 ${focusRing}`;

/**
 * „So geht’s los“ for the admins of a new company. The points tick
 * themselves off; the list goes away when all are done or on request.
 */
export const StartTile = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { data } = useGetStartQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [dismiss, dismissing] = useDismissStartMutation();
  const [makeSample, making] = useMakeSampleMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const isApp = useIsApp();
  const hasTour = !!useTour().tour?.chapters.length;
  // The apps may not lead to anything one can buy.
  const list = data?.data && {
    ...data.data,
    done: isApp ? { ...data.data.done, plan: undefined } : data.data.done,
  };
  if (!list || list.isDismissed || isStartOver(list)) return null;

  const run = async (work: () => Promise<{ error?: unknown }>) => {
    setProblem(null);
    const { error } = await work();
    if (error) setProblem(settingsProblem(error).message);
  };
  return (
    <Card
      title={t("So geht’s los")}
      icon={Rocket}
      highlight
      className={className}
      action={
        <ActionButton
          variant="quiet"
          isBusy={dismissing.isLoading}
          onClick={() => run(() => dismiss())}
        >
          {t("Ausblenden")}
        </ActionButton>
      }
    >
      <ul className="-mx-2">
        <TourRow className={rowClasses} />
        {startSteps(list).map(({ key, name, href, isDone }) => (
          <li key={key}>
            <Link href={href} className={rowClasses}>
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
                className={
                  isDone ? "text-gray-600" : "font-medium text-gray-900"
                }
              >
                {t(name)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {/* „Rundgang“ brings it along. */}
      {!hasTour && !list.sampleId && !list.done.project && (
        <div className="mt-2">
          <ActionButton
            isBusy={making.isLoading}
            onClick={() => run(() => makeSample())}
          >
            {t("Beispielprojekt ansehen")}
          </ActionButton>
        </div>
      )}
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
    </Card>
  );
};

export default StartTile;

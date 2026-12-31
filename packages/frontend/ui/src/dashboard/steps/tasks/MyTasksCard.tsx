"use client";

import { useGetMyStepsQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import {
  dueLabel,
  dueState,
} from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronRight, ListTodo } from "lucide-react";
import { useState } from "react";
import { Card } from "../../shared/page/Card";
import { buttonClasses, focusRing } from "../../shared/page/classes";

/** Without „Alle anzeigen“ at most this many. */
const SHOWN = 5;

const tomorrowOf = (today: string): string =>
  new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);

/**
 * „Meine Aufgaben“ on the overview: the open steps the user is responsible
 * for, in every Anfrage, the most urgent first. Nothing without any.
 */
export const MyTasksCard = ({
  isDueOnly = false,
  className = "",
}: {
  /** Only what is due by tomorrow. */
  isDueOnly?: boolean;
  className?: string;
}) => {
  const { isOn } = useFeatures();
  const [showAll, setShowAll] = useState(false);
  const { data } = useGetMyStepsQuery(undefined, {
    skip: !isOn("stepTasks"),
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const today = todayInVienna();
  const steps = (data?.data.steps ?? []).filter(
    ({ dueDate }) => !isDueOnly || (dueDate && dueDate <= tomorrowOf(today))
  );
  if (!isOn("stepTasks") || !steps.length) return null;

  const late = steps.filter((step) => dueState(step, today) === "overdue");
  const shown = showAll ? steps : steps.slice(0, SHOWN);
  return (
    <Card title={isDueOnly ? "Fällige Aufgaben" : "Meine Aufgaben"} icon={ListTodo} className={className}>
      <p className="-mt-1 mb-1 text-sm text-gray-600">
        {steps.length === 1 ? "1 Schritt" : `${steps.length} Schritte`}
        {late.length > 0 && (
          <strong className="font-semibold text-red-700">
            {" "}
            · {late.length} überfällig
          </strong>
        )}
      </p>
      <ul className="-mx-2">
        {shown.map((step) => {
          const due = dueLabel(step.dueDate, today);
          return (
            <li key={step._id}>
              <Link
                href={`/dashboard/submits/${step.submitId}/steps/${step._id}/general`}
                className={`flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50 ${focusRing}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium text-gray-900">
                    {step.title}
                  </span>
                  <span className="block break-words text-sm text-gray-600">
                    {step.projectName}
                    {step.company && ` · ${step.company.name}`}
                    {step.tasks.total > 0 &&
                      ` · ${step.tasks.done} von ${step.tasks.total} erledigt`}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-right text-sm ${
                    due.startsWith("Überfällig")
                      ? "font-semibold text-red-700"
                      : "text-gray-700"
                  }`}
                >
                  {due || "Ohne Frist"}
                </span>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-gray-400 max-sm:hidden"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ul>
      {steps.length > SHOWN && (
        <button
          type="button"
          onClick={() => setShowAll((all) => !all)}
          className={buttonClasses("quiet", "mt-1")}
        >
          {showAll ? "Weniger anzeigen" : `Alle ${steps.length} anzeigen`}
        </button>
      )}
    </Card>
  );
};

export default MyTasksCard;

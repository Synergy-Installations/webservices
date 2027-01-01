"use client";

import { useGetMyStepsQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { useGetTasksQuery } from "@com.synergy/frontend-backend-dashboard/api/tasks";
import { DEFAULT_TASK_FILTERS } from "@com.synergy/frontend-backend-dashboard/daily/tasks";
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
import { useT } from "../../shared/language/useT";

const MINE = { ...DEFAULT_TASK_FILTERS };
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
  const t = useT();
  const { isOn } = useFeatures();
  const [showAll, setShowAll] = useState(false);
  const { data } = useGetMyStepsQuery(undefined, {
    skip: !isOn("stepTasks"),
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const { data: free } = useGetTasksQuery(MINE, {
    skip: !isOn("allTasks"),
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const today = todayInVienna();
  const entries = [
    ...(data?.data.steps ?? []).map((step) => ({
      key: step._id,
      title: step.title,
      detail: [
        step.projectName,
        step.company?.name,
        step.tasks.total > 0 &&
          t(`${step.tasks.done} von ${step.tasks.total} erledigt`),
      ],
      dueDate: step.dueDate,
      href: `/dashboard/submits/${step.submitId}/steps/${step._id}/general`,
    })),
    // Those of the steps are counted there.
    ...(free?.data.rows ?? [])
      .filter(({ kind }) => kind === "task")
      .map((task) => ({
        key: task.key,
        title: task.title,
        detail: [task.projectName],
        dueDate: task.dueDate,
        href: "/dashboard/aufgaben",
      })),
  ]
    .filter(
      ({ dueDate }) => !isDueOnly || (dueDate && dueDate <= tomorrowOf(today))
    )
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  if (!isOn("stepTasks") || !entries.length) return null;

  const late = entries.filter((entry) => dueState(entry, today) === "overdue");
  const shown = showAll ? entries : entries.slice(0, SHOWN);
  return (
    <Card
      title={t(isDueOnly ? "Fällige Aufgaben" : "Meine Aufgaben")}
      icon={ListTodo}
      className={className}
    >
      <p className="-mt-1 mb-1 text-sm text-gray-600">
        {t(entries.length === 1 ? "1 offen" : `${entries.length} offen`)}
        {late.length > 0 && (
          <strong className="font-semibold text-red-700">
            {" "}
            {t(`· ${late.length} überfällig`)}
          </strong>
        )}
      </p>
      <ul className="-mx-2">
        {shown.map((entry) => {
          const due = dueLabel(entry.dueDate, today);
          return (
            <li key={entry.key}>
              <Link
                href={entry.href}
                className={`flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50 ${focusRing}`}
              >
                {/* In a narrow card the deadline goes below the title. */}
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
                  <span className="min-w-0 flex-[1_1_9rem]">
                    <span className="block break-words font-medium text-gray-900">
                      {entry.title}
                    </span>
                    <span className="block break-words text-sm text-gray-600">
                      {entry.detail.filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span
                    className={`text-sm ${
                      due.startsWith("Überfällig")
                        ? "font-semibold text-red-700"
                        : "text-gray-700"
                    }`}
                  >
                    {t(due || "Ohne Frist")}
                  </span>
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
      {entries.length > SHOWN && (
        <button
          type="button"
          onClick={() => setShowAll((all) => !all)}
          className={buttonClasses("flush", "mt-1")}
        >
          {t(showAll ? "Weniger anzeigen" : `Alle ${entries.length} anzeigen`)}
        </button>
      )}
    </Card>
  );
};

export default MyTasksCard;

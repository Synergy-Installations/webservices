"use client";

import { useChangeTaskMutation } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { useSetFreeTaskStateMutation } from "@com.synergy/frontend-backend-dashboard/api/tasks";
import {
  TASK_REPEATS,
  type TaskRow,
  type TaskState,
} from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import { dueLabel } from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Repeat } from "lucide-react";
import { useState } from "react";
import { problemOf } from "../offers/problem";
import { focusRing, linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Sets the state of a task, wherever it lives. */
export function useTaskState(task: TaskRow) {
  const [setFree, free] = useSetFreeTaskStateMutation();
  const [setStep, step] = useChangeTaskMutation();
  const [problem, setProblem] = useState<string | null>(null);
  return {
    isBusy: free.isLoading || step.isLoading,
    problem,
    setState: async (state: TaskState) => {
      setProblem(null);
      const answer =
        task.kind === "stepTask"
          ? await setStep({
              submitId: task.submitId!,
              stepId: task.id,
              taskId: task.taskId!,
              change: { done: state === "done" },
            })
          : await setFree({ id: task.id, state });
      if ("error" in answer) setProblem(problemOf(answer.error).message);
    },
  };
}

/** Title, project, person and date; a tick at the left. */
export const TaskItem = ({
  task,
  hideProject = false,
  onOpen,
  children,
}: {
  task: TaskRow;
  hideProject?: boolean;
  /** Only for tasks that stand for themselves. */
  onOpen: (task: TaskRow) => void;
  /** Under the text, e.g. the state on the board. */
  children?: React.ReactNode;
}) => {
  const t = useT();
  const { isBusy, problem, setState } = useTaskState(task);
  const today = todayInVienna();
  const isDone = task.state === "done";
  const due = isDone ? "" : dueLabel(task.dueDate, today);
  const stepHref =
    task.kind !== "task" &&
    `/dashboard/submits/${task.submitId}/steps/${task.id}/general`;
  const textClasses = `break-words text-left font-medium ${
    isDone ? "text-gray-600 line-through" : "text-gray-900"
  }`;
  return (
    <div className="flex items-start gap-1">
      {task.mayTick ? (
        <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            checked={isDone}
            disabled={isBusy}
            onChange={(event) =>
              setState(event.target.checked ? "done" : "open")
            }
            className={`h-5 w-5 rounded border-gray-400 accent-cyan-700 ${focusRing}`}
          />
          <span className="sr-only">{t(`„${task.title}“ erledigt`)}</span>
        </label>
      ) : (
        <span className="h-11 w-11 shrink-0" />
      )}
      <div className="min-w-0 flex-1 py-2.5 text-sm">
        {stepHref ? (
          <Link
            href={stepHref}
            className={`${textClasses} rounded hover:underline ${focusRing}`}
          >
            {task.title}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => onOpen(task)}
            className={`${textClasses} rounded hover:underline ${focusRing}`}
          >
            {task.title}
          </button>
        )}
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-gray-600">
          {due && (
            <span
              className={
                due.startsWith("Überfällig") ? "font-semibold text-red-700" : ""
              }
            >
              {t(due)}
            </span>
          )}
          {task.repeat && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
              {t(TASK_REPEATS[task.repeat])}
            </span>
          )}
          <span>{task.assigneeName ?? t("Noch niemand zuständig")}</span>
          {!hideProject && task.projectName && (
            <Link
              href={`/dashboard/submits/${task.submitId}`}
              className={`min-w-0 break-words ${linkClasses}`}
            >
              {task.projectName}
            </Link>
          )}
          {task.stepTitle && (
            <span className="min-w-0 break-words">
              {t(`Schritt „${task.stepTitle}“`)}
            </span>
          )}
          {task.needsPhoto && !isDone && <span>{t("Foto fehlt noch")}</span>}
        </p>
        {problem && (
          <p role="alert" className="mt-1 text-red-700">
            {t(problem)}
          </p>
        )}
        {children}
      </div>
    </div>
  );
};

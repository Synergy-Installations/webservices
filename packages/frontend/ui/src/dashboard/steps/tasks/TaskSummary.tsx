import {
  dueLabel,
  dueState,
} from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import {
  countTasks,
  taskCountLabel,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useT } from "../../shared/language/useT";

export interface DueText {
  text: string;
  isOverdue: boolean;
}

/** „Bis Fr., 8. 1.“ of a step, null without a date or the right to see it. */
export const dueText = (step: any): DueText | null => {
  const today = todayInVienna();
  const text = dueLabel(step?.dueDate, today);
  return text ? { text, isOverdue: dueState(step, today) === "overdue" } : null;
};

/**
 * „3 von 5 erledigt · Bis Freitag · Anna Berger“ of a step. Nothing for
 * people who may not see the tasks: the server then sends none.
 */
export const TaskSummary = ({
  step,
  due,
  small = false,
}: {
  step: any;
  due: DueText | null;
  small?: boolean;
}) => {
  const t = useT();
  if (!Array.isArray(step?.tasks)) return null;
  const count = countTasks(step.tasks);
  if (!count.total && !due && !step.assigneeName) return null;
  const texts = [
    t((count.total > 0 && taskCountLabel(count)) || null),
    step.assigneeName && t(`Zuständig: ${step.assigneeName}`),
  ].filter(Boolean);
  return (
    <p
      className={`break-words ${
        small ? "text-xs text-gray-600" : "mt-2 text-sm text-gray-700"
      }`}
    >
      {due && (
        <span className={due.isOverdue ? "font-semibold text-red-700" : ""}>
          {t(due.text)}
        </span>
      )}
      {due && texts.length > 0 && " · "}
      {texts.join(" · ")}
    </p>
  );
};

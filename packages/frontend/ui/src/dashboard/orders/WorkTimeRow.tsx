"use client";

import {
  useChangeWorkTimeMutation,
  useDeleteWorkTimeMutation,
  type WorkTimeRow as Row,
} from "@com.synergy/frontend-backend-dashboard/api/work";
import {
  hoursLabel,
  personHours,
} from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useState } from "react";
import { amountText } from "../material/materialDisplay";
import { buttonClasses } from "../shared/page/classes";
import { answerText } from "./answerText";
import { ConfirmRow } from "./ConfirmRow";
import { WorkTimeForm } from "./WorkTimeForm";
import { useT } from "../shared/language/useT";

/** The hours of one day. */
export const WorkTimeRow = ({
  submitId,
  row,
}: {
  submitId: string;
  row: Row;
}) => {
  const t = useT();
  const [change, changing] = useChangeWorkTimeMutation();
  const [remove, removing] = useDeleteWorkTimeMutation();
  const [mode, setMode] = useState<"edit" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const ref = { submitId, timeId: row._id };

  return (
    <li className="space-y-2 p-4">
      {mode === "edit" ? (
        <WorkTimeForm
          row={row}
          isSaving={changing.isLoading}
          onClose={() => setMode(null)}
          onSave={async (input) => {
            setProblem(null);
            const result = await change({ ...ref, input });
            if ("error" in result) setProblem(answerText(result.error));
            return !("error" in result);
          }}
        />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 basis-60">
            <p className="font-medium text-gray-900">
              {formatDay(row.day)} · {t(hoursLabel(personHours(row)))}
            </p>
            <p className="break-words text-sm text-gray-700">
              {[
                t(`${row.from} bis ${row.to}`),
                row.breakMinutes > 0 && t(`${row.breakMinutes} min Pause`),
                t(row.persons === 1 ? "1 Person" : `${row.persons} Personen`),
                row.names,
                row.km > 0 && t(`${amountText(row.km)} km`),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {row.note && (
              <p className="break-words text-sm text-gray-600">{row.note}</p>
            )}
          </div>
          {row.mayEdit && mode === null && (
            <div className="-mr-2 flex">
              <button
                type="button"
                onClick={() => setMode("edit")}
                className={buttonClasses("quiet", "!px-2")}
              >
                {t("Ändern")}
              </button>
              <button
                type="button"
                onClick={() => setMode("delete")}
                className={buttonClasses("quiet", "!px-2 text-red-700")}
              >
                {t("Löschen")}
              </button>
            </div>
          )}
        </div>
      )}
      {mode === "delete" && (
        <ConfirmRow
          question={t(`Die Stunden vom ${formatDay(row.day)} löschen?`)}
          yes={t("Ja, löschen")}
          isDanger
          isBusy={removing.isLoading}
          onNo={() => setMode(null)}
          onYes={async () => {
            setProblem(null);
            const result = await remove(ref);
            if ("error" in result) setProblem(answerText(result.error));
            setMode(null);
          }}
        />
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </li>
  );
};

export default WorkTimeRow;

"use client";

import {
  type MaterialInput,
  type MaterialListView,
  type MaterialRow as Row,
  useChangeMaterialMutation,
  useDeleteMaterialMutation,
} from "@com.synergy/frontend-backend-dashboard/api/materialList";
import { UNITS } from "@com.synergy/frontend-backend-dashboard/material/groups";
import {
  MATERIAL_STATES,
  type MaterialState,
  NEXT_STATE,
} from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useState } from "react";
import { answerText } from "../orders/answerText";
import { ConfirmRow } from "../orders/ConfirmRow";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { amountText, typedAmount } from "./materialDisplay";
import { MaterialForm } from "./MaterialForm";
import { useT } from "../shared/language/useT";
import { sourceWords } from "@com.synergy/frontend-backend-dashboard/platform/provenance";

/** How much was really used; shown as soon as the line is „Verbaut“. */
const InstalledField = ({
  row,
  onSave,
}: {
  row: Row;
  onSave: (installed: string) => Promise<boolean>;
}) => {
  const t = useT();
  const stored = row.installed === null ? "" : typedAmount(row.installed);
  const [value, setValue] = useState(stored);
  return (
    <label className="flex items-center gap-2 text-sm text-gray-700">
      {t("Tatsächlich verbaut")}
      <input
        type="text"
        inputMode="decimal"
        value={value}
        placeholder={amountText(row.quantity)}
        onChange={(event) => setValue(event.target.value)}
        onBlur={async () => {
          if (value.trim() !== stored && !(await onSave(value.trim()))) {
            setValue(stored);
          }
        }}
        className={`${inputClasses} !w-24 text-right`}
      />
      {t(UNITS[row.unit])}
    </label>
  );
};

/**
 * One line of the material list: a row on a wide screen, a card on a phone.
 * The state changes with one tap: the button is the step that usually comes
 * next, the list next to it has every other one.
 */
export const MaterialRow = ({
  submitId,
  row,
  mayManage,
  dealers,
  services,
}: {
  submitId: string;
  row: Row;
  mayManage: boolean;
  dealers: readonly string[];
  services?: MaterialListView["services"];
}) => {
  const t = useT();
  const [change, changing] = useChangeMaterialMutation();
  const [remove, removing] = useDeleteMaterialMutation();
  const [mode, setMode] = useState<"edit" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const next = NEXT_STATE[row.state];

  const save = async (
    fields: Partial<MaterialInput> & {
      state?: MaterialState;
      installed?: string;
    }
  ): Promise<boolean> => {
    setProblem(null);
    const result = await change({ submitId, lineId: row._id, change: fields });
    if ("error" in result) {
      setProblem(answerText(result.error));
      return false;
    }
    return true;
  };

  if (mode === "edit") {
    return (
      <li className="p-3">
        <MaterialForm
          row={row}
          dealers={dealers}
          services={services}
          isSaving={changing.isLoading}
          onClose={() => setMode(null)}
          onSave={async (input) => {
            const saved = await save(input);
            if (saved) setMode(null);
            return saved;
          }}
        />
        {problem && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {t(problem)}
          </p>
        )}
      </li>
    );
  }

  return (
    <li className="p-3 sm:px-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium text-gray-900">
            <span className="whitespace-nowrap">
              {amountText(row.quantity)} {t(UNITS[row.unit])}
            </span>{" "}
            {row.name}
          </p>
          {(row.dealer || row.note) && (
            <p className="break-words text-sm text-gray-600">
              {[row.dealer, row.note].filter(Boolean).join(" · ")}
            </p>
          )}
          {row.source && row.asOf && row.source !== "von Hand" && (
            <p className="break-words text-xs text-gray-500">
              {sourceWords(row.source, t)}, {formatDay(row.asOf)}
              {row.assumed && t(" · Annahme, bitte prüfen")}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t(`Stand von „${row.name}“`)}
            value={row.state}
            onChange={(event) =>
              save({ state: event.target.value as MaterialState })
            }
            className={`${inputClasses} !w-auto min-w-[11rem] flex-1 sm:flex-none`}
          >
            {(Object.keys(MATERIAL_STATES) as MaterialState[]).map((state) => (
              <option key={state} value={state}>
                {t(MATERIAL_STATES[state])}
              </option>
            ))}
          </select>
          {next && (
            <button
              type="button"
              onClick={() => save({ state: next })}
              className={buttonClasses("secondary")}
            >
              {t(MATERIAL_STATES[next])}
              <span className="sr-only">: „{row.name}“</span>
            </button>
          )}
        </div>
        {mayManage && (
          <div className="-mx-2 flex gap-1 lg:mx-0">
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={buttonClasses("quiet", "!px-2")}
            >
              {t("Ändern")}
              <span className="sr-only">: „{row.name}“</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("delete")}
              className={buttonClasses("quiet", "!px-2 text-red-700")}
            >
              {t("Löschen")}
              <span className="sr-only">: „{row.name}“</span>
            </button>
          </div>
        )}
      </div>
      {row.state === "installed" && (
        <div className="mt-2">
          <InstalledField
            key={row.installed}
            row={row}
            onSave={(installed) => save({ installed })}
          />
        </div>
      )}
      {mode === "delete" && (
        <div className="mt-2">
          <ConfirmRow
            question={t(`„${row.name}“ aus der Liste löschen?`)}
            yes={t("Ja, löschen")}
            isDanger
            isBusy={removing.isLoading}
            onNo={() => setMode(null)}
            onYes={async () => {
              setProblem(null);
              const result = await remove({ submitId, lineId: row._id });
              if ("error" in result) setProblem(answerText(result.error));
              setMode(null);
            }}
          />
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </li>
  );
};

export default MaterialRow;

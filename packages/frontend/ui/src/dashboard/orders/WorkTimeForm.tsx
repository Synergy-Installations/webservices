"use client";

import type {
  Typed,
  WorkTimeRow,
} from "@com.synergy/frontend-backend-dashboard/api/work";
import {
  hoursLabel,
  parseWorkTime,
  personHours,
  WORK_LIMITS,
  type WorkTimeInput,
} from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useState } from "react";
import { typedAmount } from "../material/materialDisplay";
import { buttonClasses } from "../shared/page/classes";
import { TextField } from "./Field";
import { useT } from "../shared/language/useT";

const typed = (
  row?: WorkTimeRow
): { [Key in keyof WorkTimeInput]: string } => ({
  day: row?.day ?? todayInVienna(),
  persons: String(row?.persons ?? 2),
  names: row?.names ?? "",
  from: row?.from ?? "",
  to: row?.to ?? "",
  breakMinutes: String(row?.breakMinutes ?? 30),
  km: row?.km ? typedAmount(row.km) : "",
  note: row?.note ?? "",
});

/** The hours of one day: new or to change. */
export const WorkTimeForm = ({
  row,
  isSaving,
  onSave,
  onClose,
}: {
  row?: WorkTimeRow;
  isSaving: boolean;
  onSave: (input: Typed<WorkTimeInput>) => Promise<boolean>;
  onClose: () => void;
}) => {
  const t = useT();
  const [input, setInput] = useState(() => typed(row));
  const set = (key: keyof WorkTimeInput) => (value: string) =>
    setInput((before) => ({ ...before, [key]: value }));
  const parsed = parseWorkTime(input);

  return (
    <form
      className="rounded-lg bg-gray-50 p-3 sm:p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await onSave(input)) onClose();
      }}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <TextField
          label={t("Tag")}
          type="date"
          required
          max={todayInVienna()}
          value={input.day}
          onChange={set("day")}
          className="max-sm:col-span-2"
        />
        <TextField
          label={t("Von")}
          type="time"
          required
          value={input.from}
          onChange={set("from")}
        />
        <TextField
          label={t("Bis")}
          type="time"
          required
          value={input.to}
          onChange={set("to")}
        />
        <TextField
          label={t("Pause (Minuten)")}
          inputMode="numeric"
          value={input.breakMinutes}
          onChange={set("breakMinutes")}
        />
        <TextField
          label={t("Personen")}
          inputMode="numeric"
          required
          value={input.persons}
          onChange={set("persons")}
        />
        <TextField
          label={t("Wer?")}
          value={input.names}
          maxLength={WORK_LIMITS.names}
          onChange={set("names")}
          className="col-span-2"
        />
        <TextField
          label={t("Fahrt (km gesamt)")}
          inputMode="decimal"
          value={input.km}
          onChange={set("km")}
        />
        <TextField
          label={t("Notiz")}
          value={input.note}
          maxLength={WORK_LIMITS.note}
          onChange={set("note")}
          className="col-span-2 sm:col-span-4"
        />
      </div>
      <p className="mt-2 text-sm text-gray-600" role="status">
        {t(
          "value" in parsed
            ? `Zusammen ${hoursLabel(personHours(parsed.value))}.`
            : input.from && input.to
              ? parsed.error
              : "Stunden einer Zusatzleistung bitte nur dort eintragen."
        )}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isSaving}
          className={buttonClasses("primary")}
        >
          {t("Speichern")}
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
};

export default WorkTimeForm;

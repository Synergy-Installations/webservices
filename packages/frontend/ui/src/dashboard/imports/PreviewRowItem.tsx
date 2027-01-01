"use client";

import { useState } from "react";
import { useChangeImportRowMutation } from "@com.synergy/frontend-backend-dashboard/api/imports";
import {
  type ImportTable,
  NEW_PROJECT,
  type PreviewRow,
  ROW_CHOICES,
  ROW_STATES,
  type RowChoice,
  type RowState,
  TWIN_REASONS,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import { IMPORT_FIELDS } from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import {
  ActionButton,
  ProblemText,
  SelectField,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { useT } from "../shared/language/useT";
import { StatusBadge, type StatusTone } from "../shared/page/StatusBadge";

const TONES: Record<RowState, StatusTone> = {
  new: "success",
  added: "info",
  same: "neutral",
  skipped: "neutral",
  error: "warning",
};

/** One row of a list: what it becomes, why not, and putting it right. */
export const PreviewRowItem = ({
  id,
  row,
  table,
}: {
  id: string;
  row: PreviewRow;
  table: ImportTable;
}) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const [change, { isLoading, error }] = useChangeImportRowMutation();
  const shown = table.mapping.flatMap((field, index) => {
    const cell = field && row.cells[index];
    return cell ? [cell] : [];
  });
  const at = row.place ? t(row.place) : t(`Zeile ${row.row}`);
  const choose = (choice: RowChoice | null) =>
    change({ id, table: table.id, row: row.row, choice });
  return (
    <li className="py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="line-clamp-3 min-w-0 break-words text-gray-900">
          {shown.join(" · ") || t("(leer)")}
        </p>
        <StatusBadge tone={TONES[row.state]}>
          {t(ROW_STATES[row.state])}
        </StatusBadge>
      </div>
      <p className="text-gray-600">
        {at}
        {row.isFixed && ` · ${t("von Ihnen geändert")}`}
      </p>
      {row.twin && (
        <p className="break-words text-gray-600">
          {t(TWIN_REASONS[row.twin.by])}: {row.twin.name}
        </p>
      )}
      {row.problems.map(({ column, text }, index) => (
        <p
          key={index}
          className={`break-words ${row.state === "error" ? "text-red-700" : "text-amber-900"}`}
        >
          {column !== null && table.columns[column] && (
            <span className="font-medium">{table.columns[column]}: </span>
          )}
          {t(text)}
        </p>
      ))}
      {isOpen ? (
        <RowForm
          id={id}
          row={row}
          table={table}
          onClose={() => setIsOpen(false)}
        />
      ) : (
        <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
          <ActionButton variant="quiet" onClick={() => setIsOpen(true)}>
            {t("Ändern")}
            <span className="sr-only">: {at}</span>
          </ActionButton>
          {(row.twin || row.choice) && (
            <SelectField
              className="w-56"
              label={t(`Was geschieht mit ${at}?`)}
              hideLabel
              empty={t("Wie für die ganze Liste")}
              options={t.all(ROW_CHOICES)}
              value={row.choice ?? ""}
              disabled={isLoading}
              onChange={(value) => choose((value || null) as RowChoice | null)}
            />
          )}
          {row.projects.length > 0 && (
            <SelectField
              className="w-72 max-w-full"
              label={t(`Zu welchem Projekt gehört ${at}?`)}
              empty={t("Wie vorgeschlagen")}
              options={{
                ...Object.fromEntries(
                  row.projects.map(({ key, name }) => [key, name])
                ),
                ...(table.targets.includes("project")
                  ? { [NEW_PROJECT]: t("Ein neues Projekt") }
                  : {}),
              }}
              value={row.project ?? ""}
              disabled={isLoading}
              onChange={(value) =>
                change({
                  id,
                  table: table.id,
                  row: row.row,
                  project: value || null,
                })
              }
            />
          )}
          {!row.twin && !row.choice && row.state !== "skipped" && (
            <ActionButton
              variant="quiet"
              isBusy={isLoading}
              onClick={() => choose("off")}
            >
              {t("Weglassen")}
              <span className="sr-only">: {at}</span>
            </ActionButton>
          )}
        </div>
      )}
      <ProblemText>{t(error ? problemOf(error).message : null)}</ProblemText>
    </li>
  );
};

const RowForm = ({
  id,
  row,
  table,
  onClose,
}: {
  id: string;
  row: PreviewRow;
  table: ImportTable;
  onClose: () => void;
}) => {
  const t = useT();
  const [change, { isLoading, error }] = useChangeImportRowMutation();
  const [cells, setCells] = useState<Record<number, string>>({});
  const save = async () => {
    const answer = Object.keys(cells).length
      ? await change({ id, table: table.id, row: row.row, cells })
      : {};
    if (!("error" in answer)) onClose();
  };
  return (
    <div className="mt-2 rounded-lg bg-gray-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {table.mapping.map(
          (field, index) =>
            field && (
              <TextField
                key={index}
                label={t(IMPORT_FIELDS[field].label)}
                value={cells[index] ?? row.cells[index] ?? ""}
                maxLength={2000}
                error={
                  row.state === "error"
                    ? t(
                        row.problems.find(({ column }) => column === index)
                          ?.text
                      )
                    : undefined
                }
                onChange={(value) =>
                  setCells((before) => ({ ...before, [index]: value }))
                }
              />
            )
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isLoading} onClick={save}>
          {t("Speichern")}
        </ActionButton>
        <ActionButton disabled={isLoading} onClick={onClose}>
          {t("Abbrechen")}
        </ActionButton>
      </div>
      <ProblemText className="mt-2">
        {t(error ? problemOf(error).message : null)}
      </ProblemText>
    </div>
  );
};

"use client";

import { useState } from "react";
import {
  type TableChange,
  useChangeImportTableMutation,
} from "@com.synergy/frontend-backend-dashboard/api/imports";
import type { MappedBy } from "@com.synergy/frontend-backend-dashboard/dataImport/mapping";
import {
  DUPLICATE_RULES,
  type DuplicateRule,
  type ImportRunView,
  type ImportTable,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import {
  type FieldKey,
  fieldsFor,
  IMPORT_FIELDS,
  type ImportTarget,
} from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import {
  ActionButton,
  CheckField,
  ProblemText,
  SelectField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { TableOptionFields } from "./TableOptionFields";
import { TargetChoice } from "./TargetChoice";

const BY: Partial<Record<MappedBy, string>> = {
  memory: "wie beim letzten Mal",
  content: "nach dem Inhalt erraten",
  claude: "Vorschlag von Claude",
};

/** One list: what is in it, and which column becomes what. */
export const TableCard = ({
  run,
  table,
  allowed,
}: {
  run: ImportRunView;
  table: ImportTable;
  allowed: readonly ImportTarget[];
}) => {
  const t = useT();
  const [change, { isLoading, error }] = useChangeImportTableMutation();
  const save = (next: TableChange) =>
    change({ id: run._id, table: table.id, change: next });
  const open = table.mapping.filter((field) => !field).length;
  const isRemembered = table.by.includes("memory");
  // Known lists and everything that fits stay closed: less to read.
  const [isOpen, setIsOpen] = useState(
    !isRemembered && !table.isRead && open > 0
  );
  const fields = fieldsFor(table.targets);

  const choose = (index: number, field: FieldKey | null) =>
    save({
      targets: table.targets,
      mapping: table.mapping.map((own, at) =>
        at === index ? field : field && own === field ? null : own
      ),
    });
  return (
    <Card title={table.name}>
      <CheckField
        label={t(
          table.rows === 1
            ? "Diese Liste übernehmen (1 Zeile)"
            : `Diese Liste übernehmen (${table.rows} Zeilen)`
        )}
        checked={table.isOn}
        disabled={isLoading}
        onChange={(isOn) => save({ isOn })}
      />
      {table.isOn && (
        <div className="mt-2 flex flex-col gap-4">
          <TargetChoice
            label={t("Was steht in der Liste?")}
            allowed={allowed}
            value={table.targets}
            disabled={isLoading}
            onChange={(targets) => save({ targets })}
          />
          {table.targets.length > 0 && (
            <>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-gray-700">
                    {isRemembered
                      ? t("Die Spalten sind zugeordnet wie beim letzten Mal.")
                      : open
                        ? t(
                            open === 1
                              ? "1 Spalte bleibt weg."
                              : `${open} Spalten bleiben weg.`
                          )
                        : t("Alle Spalten sind zugeordnet.")}
                  </p>
                  <ActionButton
                    variant="quiet"
                    onClick={() => setIsOpen(!isOpen)}
                  >
                    {t(isOpen ? "Spalten ausblenden" : "Spalten ansehen")}
                  </ActionButton>
                </div>
                {isOpen && (
                  <ul className="mt-1 divide-y divide-gray-100">
                    {table.columns.map((heading, index) => (
                      <Column
                        key={index}
                        heading={heading}
                        samples={table.samples[index] ?? []}
                        field={table.mapping[index] ?? null}
                        by={table.by[index] ?? null}
                        fields={fields}
                        disabled={isLoading}
                        onChange={(field) => choose(index, field)}
                      />
                    ))}
                  </ul>
                )}
              </div>
              {!table.targets.every((target) => target === "article") && (
                <SelectField
                  className="sm:max-w-sm"
                  label={t("Wenn jemand wahrscheinlich schon da ist")}
                  options={t.all(DUPLICATE_RULES)}
                  value={table.options.duplicates}
                  disabled={isLoading}
                  help={t(
                    "Was schon dasteht, wird nie überschrieben, nur ergänzt."
                  )}
                  onChange={(duplicates) =>
                    save({
                      options: { duplicates: duplicates as DuplicateRule },
                    })
                  }
                />
              )}
              <TableOptionFields
                table={table}
                disabled={isLoading}
                onChange={(options) => save({ options })}
              />
            </>
          )}
          <ProblemText>
            {t(error ? problemOf(error).message : null)}
          </ProblemText>
        </div>
      )}
    </Card>
  );
};

const Column = ({
  heading,
  samples,
  field,
  by,
  fields,
  disabled,
  onChange,
}: {
  heading: string;
  samples: readonly string[];
  field: FieldKey | null;
  by: MappedBy | null;
  fields: readonly FieldKey[];
  disabled: boolean;
  onChange: (field: FieldKey | null) => void;
}) => {
  const t = useT();
  const hint = by ? BY[by] : undefined;
  return (
    <li className="grid gap-x-4 gap-y-1 py-3 text-sm sm:grid-cols-2 sm:items-start">
      <div className="min-w-0">
        <p className="break-words font-medium text-gray-900">{heading}</p>
        {samples.length > 0 && (
          <p className="line-clamp-2 break-words text-gray-600">
            {samples.slice(0, 3).join(" · ")}
          </p>
        )}
      </div>
      <SelectField
        label={t(`„${heading}“ wird zu`)}
        hideLabel
        empty={t("Weglassen")}
        options={Object.fromEntries(
          fields.map((key) => [key, t(IMPORT_FIELDS[key].label)])
        )}
        value={field ?? ""}
        disabled={disabled}
        help={t(hint)}
        onChange={(value) => onChange((value || null) as FieldKey | null)}
      />
    </li>
  );
};

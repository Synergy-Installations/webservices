"use client";

import {
  type CustomField,
  FIELD_LIMITS,
  FIELD_PEOPLE,
  FIELD_TARGETS,
  FIELD_TYPES,
  type FieldPerson,
  type FieldTarget,
  type FieldType,
  fieldTypesOf,
  groupedFields,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useState } from "react";
import { AskFirst } from "../../calendar/AskFirst";
import { Field, TextField } from "../../orders/Field";
import { SaveRow } from "../../settings/SaveRow";
import { SettingsLoading } from "../../settings/SettingsLoading";
import { buttonClasses, inputClasses } from "../../shared/page/classes";
import { movedKeys } from "../ArrangeList";
import { ChoiceBar } from "../ChoiceBar";
import { checkClasses } from "../formClasses";
import { useSetupDraft } from "../useSetupDraft";
import { WithPreview } from "../WithPreview";
import {
  listTicks,
  newField,
  optionLines,
  withOptionLines,
} from "./fieldDraft";
import { FieldInput } from "./FieldInput";
import { useT } from "../../shared/language/useT";

const TARGETS = (Object.keys(FIELD_TARGETS) as FieldTarget[]).map((key) => ({
  key,
  name: FIELD_TARGETS[key],
}));
const PEOPLE = Object.keys(FIELD_PEOPLE) as FieldPerson[];

/** „Eigene Felder“: what a company wants to know in its projects. */
export const FieldsEditor = () => {
  const t = useT();
  const draft = useSetupDraft("customFields");
  const [target, setTarget] = useState<FieldTarget>("project");
  const [openId, setOpenId] = useState<string | null>(null);
  const [type, setType] = useState<FieldType>("text");
  const { value } = draft;
  if (!value) return <SettingsLoading query={draft.query} />;

  const { fields } = value;
  const here = fields.filter((field) => field.target === target);
  const shown = here.filter(({ isRetired }) => !isRetired);
  const retired = here.filter(({ isRetired }) => isRetired);
  const setFields = (next: CustomField[]) => draft.change({ fields: next });
  const change = (id: string, part: Partial<CustomField>) =>
    setFields(
      fields.map((field) => (field.id === id ? { ...field, ...part } : field))
    );
  const isStored = (id: string) =>
    !!draft.stored?.fields.some((field) => field.id === id);
  const move = (id: string, by: 1 | -1) => {
    const order = movedKeys(
      shown.map((field) => field.id),
      id,
      by
    );
    setFields([
      ...order.map((key) => fields.find((field) => field.id === key)!),
      ...fields.filter((field) => !order.includes(field.id)),
    ]);
  };

  return (
    <>
      <ChoiceBar
        label={t("Wozu die Felder gehören")}
        choices={TARGETS.map((entry) => ({
          ...entry,
          name: t(entry.name),
          mark: String(
            fields.filter(
              (field) => field.target === entry.key && !field.isRetired
            ).length || ""
          ),
        }))}
        value={target}
        onChange={(key) => {
          setTarget(key);
          setType("text");
        }}
      />
      <WithPreview
        preview={
          shown.length ? (
            <div className="space-y-5">
              {groupedFields(shown, t).map((group) => (
                <div key={group.title} className="space-y-3">
                  <p className="font-semibold text-gray-900">{group.title}</p>
                  {group.fields.map((field) => (
                    <PreviewField key={field.id} field={field} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-600">{t("Noch keine Felder.")}</p>
          )
        }
      >
        {draft.errors.fields && (
          <p role="alert" className="mb-3 text-sm text-red-700">
            {t(draft.errors.fields)}
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {shown.map((field, index) => (
            <li
              key={field.id}
              className="rounded-lg border border-gray-200 bg-white p-2 sm:p-3"
            >
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-expanded={openId === field.id}
                  onClick={() =>
                    setOpenId(openId === field.id ? null : field.id)
                  }
                  className={buttonClasses(
                    "quiet",
                    "min-w-0 flex-1 !justify-start text-left"
                  )}
                >
                  {openId === field.id ? (
                    <ChevronUp className="h-4 w-4 shrink-0" aria-hidden />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0 break-words">
                    {field.label || t("Ohne Namen")}
                    <span className="block text-xs font-normal text-gray-600">
                      {t(FIELD_TYPES[field.type])}
                      {field.required && t(" · Pflicht")}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => move(field.id, -1)}
                  className={buttonClasses("quiet", "px-2.5")}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">
                    {t(`${field.label} nach oben`)}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={index === shown.length - 1}
                  onClick={() => move(field.id, 1)}
                  className={buttonClasses("quiet", "px-2.5")}
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">
                    {t(`${field.label} nach unten`)}
                  </span>
                </button>
              </div>
              {Object.entries(draft.errors)
                .filter(([key]) => key.startsWith(`${field.id}.`))
                .map(([key, message]) => (
                  <p
                    key={key}
                    role="alert"
                    className="px-4 text-sm text-red-700"
                  >
                    {t(message)}
                  </p>
                ))}
              {openId === field.id && (
                <FieldSettings
                  field={field}
                  groups={groupedFields(shown, t).map(({ title }) => title)}
                  onChange={(part) => change(field.id, part)}
                  onDelete={() =>
                    // Never saved: nothing to keep.
                    isStored(field.id)
                      ? change(field.id, { isRetired: true })
                      : setFields(fields.filter(({ id }) => id !== field.id))
                  }
                />
              )}
            </li>
          ))}
        </ul>

        {fields.length < FIELD_LIMITS.fields && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field label={t("Neues Feld")} className="min-w-[11rem]">
              <select
                value={type}
                onChange={(event) => setType(event.target.value as FieldType)}
                className={`font-normal ${inputClasses}`}
              >
                {fieldTypesOf(target).map((key) => (
                  <option key={key} value={key}>
                    {t(FIELD_TYPES[key])}
                  </option>
                ))}
              </select>
            </Field>
            <button
              type="button"
              onClick={() => {
                const field = newField(target, type);
                setFields([...fields, field]);
                setOpenId(field.id);
              }}
              className={buttonClasses("secondary")}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("Hinzufügen")}
            </button>
          </div>
        )}

        {retired.length > 0 && (
          <details className="mt-5">
            <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-medium text-gray-900">
              {t(`Gelöschte Felder (${retired.length})`)}
            </summary>
            <p className="mb-2 text-sm text-gray-600">
              {t("Was eingetragen war, ist noch da.")}
            </p>
            <ul className="flex flex-col gap-2">
              {retired.map((field) => (
                <li
                  key={field.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-white p-2 pl-3"
                >
                  <span className="min-w-0 flex-1 break-words text-gray-700">
                    {field.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => change(field.id, { isRetired: false })}
                    className={buttonClasses("secondary")}
                  >
                    {t("Zurückholen")}
                  </button>
                  <AskFirst
                    className={buttonClasses("quiet", "!text-red-700")}
                    question={t(
                      `„${field.label}“ und alles, was eingetragen war, nach dem Speichern löschen?`
                    )}
                    yes={t("Ja, endgültig entfernen")}
                    onYes={() =>
                      setFields(fields.filter(({ id }) => id !== field.id))
                    }
                  >
                    {t("Endgültig entfernen")}
                  </AskFirst>
                </li>
              ))}
            </ul>
          </details>
        )}
      </WithPreview>
      <SaveRow {...draft.row} />
    </>
  );
};

const PreviewField = ({ field }: { field: CustomField }) => {
  const [value, setValue] = useState<unknown>(null);
  return (
    <FieldInput field={field} value={value} upload={null} onChange={setValue} />
  );
};

const PeopleChecks = ({
  legend,
  choices,
  checked,
  onChange,
}: {
  legend: string;
  choices: readonly FieldPerson[];
  checked: readonly FieldPerson[];
  onChange: (checked: FieldPerson[]) => void;
}) => {
  const t = useT();
  return (
    <fieldset>
      <legend className="text-sm font-medium text-gray-900">{legend}</legend>
      {choices.length === 0 && (
        <p className="py-2 text-sm text-gray-600">
          {t("Nur Administratoren.")}
        </p>
      )}
      <div className="flex flex-wrap gap-x-5">
        {choices.map((person) => (
          <label
            key={person}
            className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
          >
            <input
              type="checkbox"
              checked={checked.includes(person)}
              onChange={(event) =>
                onChange(
                  PEOPLE.filter((other) =>
                    other === person
                      ? event.target.checked
                      : checked.includes(other)
                  )
                )
              }
              className={checkClasses}
            />
            {t(FIELD_PEOPLE[person])}
          </label>
        ))}
      </div>
    </fieldset>
  );
};

const FieldSettings = ({
  field,
  groups,
  onChange,
  onDelete,
}: {
  field: CustomField;
  groups: readonly string[];
  onChange: (part: Partial<CustomField>) => void;
  onDelete: () => void;
}) => {
  const t = useT();
  return (
    <div className="mt-2 space-y-4 border-t border-gray-100 p-2 pt-4">
      <TextField
        label={t("Name")}
        value={field.label}
        maxLength={FIELD_LIMITS.label}
        onChange={(label) => onChange({ label })}
      />
      {(field.type === "choice" || field.type === "choices") && (
        <Field label={t("Auswahl")} hint={t("Eine Möglichkeit pro Zeile.")}>
          <textarea
            rows={4}
            value={optionLines(field)}
            onChange={(event) =>
              onChange({ options: withOptionLines(field, event.target.value) })
            }
            className={`font-normal ${inputClasses}`}
          />
        </Field>
      )}
      {field.type === "number" && (
        <TextField
          label={t("Einheit")}
          hint={t("Steht hinter der Zahl, zum Beispiel kWp.")}
          value={field.unit}
          maxLength={FIELD_LIMITS.unit}
          onChange={(unit) => onChange({ unit })}
        />
      )}
      <TextField
        label={t("Hilfe")}
        hint={t("Ein kurzer Satz unter dem Feld (freiwillig).")}
        value={field.help}
        maxLength={FIELD_LIMITS.help}
        onChange={(help) => onChange({ help })}
      />
      <TextField
        label={t("Überschrift")}
        hint={t("Felder mit derselben Überschrift stehen zusammen.")}
        value={field.group}
        maxLength={FIELD_LIMITS.group}
        list={`groups-${field.id}`}
        onChange={(group) => onChange({ group })}
      />
      <datalist id={`groups-${field.id}`}>
        {groups.map((group) => (
          <option key={group} value={group} />
        ))}
      </datalist>
      <PeopleChecks
        legend={t("Wer sieht es?")}
        choices={PEOPLE}
        checked={field.seenBy}
        onChange={(seenBy) =>
          onChange({
            seenBy,
            changedBy: field.changedBy.filter((person) =>
              seenBy.includes(person)
            ),
          })
        }
      />
      <PeopleChecks
        legend={t("Wer füllt es aus?")}
        choices={field.seenBy}
        checked={field.changedBy}
        onChange={(changedBy) => onChange({ changedBy })}
      />
      <div>
        {[
          ["required", t("Muss ausgefüllt sein")] as const,
          ...listTicks(field),
        ].map(([key, name]) => (
          <label
            key={key}
            className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
          >
            <input
              type="checkbox"
              checked={field[key]}
              onChange={(event) => onChange({ [key]: event.target.checked })}
              className={checkClasses}
            />
            {t(name)}
          </label>
        ))}
      </div>
      <AskFirst
        className={buttonClasses("flush", "!text-red-700")}
        question={t(
          "Feld löschen? Was eingetragen war, bleibt vorerst erhalten."
        )}
        yes={t("Ja, löschen")}
        onYes={onDelete}
      >
        {t("Feld löschen")}
      </AskFirst>
    </div>
  );
};

export default FieldsEditor;

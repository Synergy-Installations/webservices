"use client";

import {
  type FieldPlace,
  type FieldView,
  useGetCustomFieldsQuery,
  useSaveCustomFieldsMutation,
} from "@com.synergy/frontend-backend-dashboard/api/customFields";
import {
  type FileValue,
  groupedFields,
  linkHref,
  valueText,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { settingsProblem } from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { buttonClasses, linkClasses } from "../../shared/page/classes";
import { DetailList } from "../../shared/page/DetailList";
import { changedInputs, type FieldInputs, inputsOf } from "./fieldDraft";
import { FieldFileLinks } from "./FieldFiles";
import { FieldInput } from "./FieldInput";
import { useT } from "../../shared/language/useT";

type Values = Readonly<Record<string, unknown>>;

/** The own fields of a place, if the company has some and one sees them. */
export function useOwnFields(place: FieldPlace) {
  const t = useT();
  const { isOn } = useFeatures();
  const { data } = useGetCustomFieldsQuery(place, { skip: !isOn("ownFields") });
  const view = isOn("ownFields") ? data?.data : undefined;
  return {
    groups: groupedFields(view?.fields ?? [], t),
    valuesOf: (id: string): Values => view?.values[id] ?? {},
  };
}

const FieldValueView = ({
  submitId,
  field,
  value,
}: {
  submitId: string;
  field: FieldView;
  value: unknown;
}) => {
  const t = useT();
  const text = valueText(field, value, t);
  if (!text) {
    return (
      <span className="text-gray-500">
        {t(field.required ? "Fehlt noch" : "–")}
      </span>
    );
  }
  if (field.type === "file") {
    return <FieldFileLinks submitId={submitId} files={value as FileValue[]} />;
  }
  const href = field.type === "link" ? linkHref(text) : null;
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`break-all ${linkClasses}`}
    >
      {text}
    </a>
  ) : (
    <>{text}</>
  );
};

const FieldForm = ({
  place,
  taskId,
  fields,
  values,
  onClose,
}: {
  place: FieldPlace;
  taskId?: string;
  fields: readonly FieldView[];
  values: Values;
  onClose: () => void;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveCustomFieldsMutation();
  const [opened] = useState<FieldInputs>(() => inputsOf(fields, values));
  const [inputs, setInputs] = useState(opened);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const changed = changedInputs(opened, inputs);
        if (!Object.keys(changed).length) return onClose();
        const result = await save({ place, taskId, values: changed });
        if ("error" in result) {
          const { message, fields: wrong } = settingsProblem(result.error);
          setProblem(message);
          setErrors(wrong);
          return;
        }
        onClose();
      }}
    >
      {fields.map((field) => (
        <FieldInput
          key={field.id}
          field={field}
          value={inputs[field.id]}
          error={t(errors[field.id])}
          upload={{ submitId: place.submitId, stepId: place.stepId }}
          onChange={(value) =>
            setInputs((current) => ({ ...current, [field.id]: value }))
          }
        />
      ))}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(problem)}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isLoading}
          className={buttonClasses("primary")}
        >
          {t("Speichern")}
        </button>
        <button
          type="button"
          disabled={isLoading}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
};

/** One group of own fields: to read, and with „Bearbeiten“ to fill in. */
const FieldGroup = ({
  place,
  title,
  fields,
  values,
}: {
  place: FieldPlace;
  title: string;
  fields: readonly FieldView[];
  values: Values;
}) => {
  const t = useT();
  const [isEditing, setIsEditing] = useState(false);
  const open = fields.filter(({ mayChange }) => mayChange);
  // Empty lines only for people who can fill them in.
  const shown = fields.filter(
    (field) => field.mayChange || valueText(field, values[field.id])
  );
  if (!shown.length) return null;
  return (
    <Card
      title={title}
      action={
        open.length > 0 &&
        !isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className={buttonClasses("quiet", "!text-cyan-700")}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t("Bearbeiten")}
            <span className="sr-only">: {title}</span>
          </button>
        )
      }
    >
      {isEditing ? (
        <FieldForm
          place={place}
          fields={open}
          values={values}
          onClose={() => setIsEditing(false)}
        />
      ) : (
        <DetailList
          rows={shown.map((field) => ({
            key: field.id,
            label: field.label,
            value: (
              <FieldValueView
                submitId={place.submitId}
                field={field}
                value={values[field.id]}
              />
            ),
          }))}
        />
      )}
    </Card>
  );
};

/** „Eigene Felder“ of a project or a step, each group in a card. */
export const OwnFields = ({
  place,
  className = "space-y-4",
}: {
  place: FieldPlace;
  className?: string;
}) => {
  const { groups, valuesOf } = useOwnFields(place);
  if (!groups.length) return null;
  const values = valuesOf(place.stepId ?? place.submitId);
  return (
    <div className={`empty:hidden ${className}`}>
      {groups.map(({ title, fields }) => (
        <FieldGroup
          key={title}
          place={place}
          title={title}
          fields={fields}
          values={values}
        />
      ))}
    </div>
  );
};

/** The own fields of one task, in small below it. */
export const TaskOwnFields = ({
  submitId,
  stepId,
  taskId,
}: {
  submitId: string;
  stepId: string;
  taskId: string;
}) => {
  const t = useT();
  const place: FieldPlace = { submitId, of: "task", stepId };
  const { groups, valuesOf } = useOwnFields(place);
  const [isEditing, setIsEditing] = useState(false);
  const fields = groups.flatMap((group) => group.fields);
  const values = valuesOf(taskId);
  const open = fields.filter(({ mayChange }) => mayChange);
  const filled = fields.filter((field) => valueText(field, values[field.id]));
  if (!open.length && !filled.length) return null;
  if (isEditing) {
    return (
      <div className="mb-2 ml-9 rounded-lg bg-gray-50 p-3">
        <FieldForm
          place={place}
          taskId={taskId}
          fields={open}
          values={values}
          onClose={() => setIsEditing(false)}
        />
      </div>
    );
  }
  return (
    <div className="pb-1 pl-9 text-sm">
      {filled.length > 0 && (
        <dl>
          {filled.map((field) => (
            <div key={field.id} className="flex flex-wrap gap-x-1.5">
              <dt className="text-gray-600">{field.label}:</dt>
              <dd className="break-words text-gray-900">
                <FieldValueView
                  submitId={submitId}
                  field={field}
                  value={values[field.id]}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {open.length > 0 && (
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          className={buttonClasses("flush")}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          {t(filled.length ? "Angaben ändern" : "Angaben eintragen")}
        </button>
      )}
    </div>
  );
};

export default OwnFields;

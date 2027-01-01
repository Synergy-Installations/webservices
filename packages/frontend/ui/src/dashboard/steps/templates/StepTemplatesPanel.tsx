"use client";
import { useMemo, useState } from "react";
import { Check, ChevronDown, ListChecks, Loader2 } from "lucide-react";
import { useGetCustomFieldsQuery } from "@com.synergy/frontend-backend-dashboard/api/customFields";
import { useGetStepTemplatesQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { answersByKey } from "@com.synergy/frontend-backend-dashboard/builder/answerValues";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { serviceKeysOf } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import { valueSourcesOf } from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
import { useApplyStepTemplatesMutation } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { buildStepTemplate } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import {
  compareWithSteps,
  submitScopeOf,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import {
  buttonClasses,
  focusRing,
  inputClasses,
} from "../../shared/page/classes";
import {
  appliedText,
  createLabel,
  initialSelection,
  scopeLines,
  taskCountText,
  templateErrorText,
} from "./templateDisplay";
import { useServices } from "../../services/useServices";
import { useT } from "../../shared/language/useT";

export interface StepTemplatesPanelProps {
  submitId: string;
  /** The Anfrage: its answers say which steps the Vorlage proposes. */
  submit:
    | { data?: unknown; manual?: unknown; services?: unknown }
    | null
    | undefined;
  /** Titles of the steps the Anfrage has (to see what is there already). */
  stepTitles: string[];
}

/**
 * The Vorlage of an Anfrage in its steps (admins and "Projekte anlegen"):
 * every step of an order as a checklist. Ticked at first are the steps the
 * answers of the Anfrage need; the office takes away what this order does
 * not need, or ticks more, and creates them. Steps already there are shown,
 * not created again.
 */
export const StepTemplatesPanel = ({
  submitId,
  submit,
  stepTitles,
}: StepTemplatesPanelProps) => {
  const t = useT();
  const [applyTemplate, { isLoading }] = useApplyStepTemplatesMutation();
  // null: the proposal; else what the user ticked.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  // Until they are loaded, the standard Vorlage of the program; the button
  // waits, so that nothing is created from the wrong one.
  const { data: templatesData, isLoading: isLoadingTemplates } =
    useGetStepTemplatesQuery();
  const templates = templatesData?.data.templates ?? [];
  const [templateKey, setTemplateKey] = useState<string | null>(null);
  const template =
    templates.find((entry) => entry.key === templateKey) ?? templates[0];

  const { isOn } = useFeatures();
  // Only if a condition of the Vorlage asks about them.
  const { data: ownFields, isLoading: isLoadingFields } =
    useGetCustomFieldsQuery(
      { submitId, of: "project" },
      {
        skip:
          !template ||
          !isOn("ownFields") ||
          !valueSourcesOf(template).has("field"),
      }
    );
  const services = useServices();
  const scope = useMemo(
    () => ({
      ...submitScopeOf(submit),
      values: {
        answer: answersByKey(submit),
        field: ownFields?.data.values[submitId],
        service: { service: serviceKeysOf(submit, services) },
      },
    }),
    [ownFields, services, submit, submitId]
  );
  const rows = useMemo(
    () => compareWithSteps(buildStepTemplate(scope, template), stepTitles),
    [scope, stepTitles, template]
  );
  const proposal = useMemo(() => initialSelection(rows), [rows]);
  const selected = (picked ?? proposal).filter((key) =>
    rows.some((row) => row.key === key && !row.exists)
  );
  const hasSteps = stepTitles.length > 0;

  const toggle = (key: string) => {
    setNotice(null);
    setPicked(
      selected.includes(key)
        ? selected.filter((other) => other !== key)
        : [...selected, key]
    );
  };

  const create = async () => {
    if (isLoading || isLoadingTemplates || isLoadingFields) return;
    if (!selected.length) return;
    setNotice(null);
    const result = await applyTemplate({
      submitId,
      templateKey: template?.key,
      stepKeys: selected,
    });
    if ("error" in result) {
      setNotice({ tone: "error", text: templateErrorText(result.error) });
      return;
    }
    setPicked(null);
    setNotice({ tone: "success", text: appliedText(result.data.data) });
  };

  return (
    <section
      aria-labelledby="step-template-title"
      className="rounded-xl border border-synergy-light-grey bg-white p-3"
    >
      <div className="flex items-center gap-2">
        <ListChecks
          aria-hidden="true"
          className="h-5 w-5 shrink-0 text-gray-500"
        />
        <h3 id="step-template-title" className="text-base font-bold">
          {t("Vorlage für diese Anfrage")}
        </h3>
      </div>
      {templates.length > 1 && (
        <label className="mt-2 block text-sm font-medium text-gray-900 sm:max-w-sm">
          <span className="mb-1 block">{t("Welche Vorlage?")}</span>
          <select
            value={template?.key ?? ""}
            onChange={(event) => {
              setTemplateKey(event.target.value);
              setPicked(null);
              setNotice(null);
            }}
            className={inputClasses}
          >
            {templates.map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="mt-1 text-sm text-gray-600">
        {t(
          hasSteps
            ? "Haken Sie an, was noch fehlt. Schritte, die schon da sind, entstehen nicht doppelt."
            : "Angehakt ist, was diese Anfrage braucht. Nehmen Sie weg, was nicht nötig ist, oder haken Sie mehr an."
        )}
      </p>
      <ul className="mt-1 text-xs text-gray-500">
        {scopeLines(scope).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={`mt-2 rounded-lg px-3 py-2 text-sm ${
            notice.tone === "error"
              ? "bg-red-50 text-red-700"
              : "bg-green-50 text-green-800"
          }`}
        >
          {t(notice.text)}
        </p>
      )}

      <fieldset className="mt-3">
        <legend className="sr-only">{t("Schritte der Vorlage")}</legend>
        <ol className="flex flex-col gap-1">
          {rows.map((row) => {
            const id = `template-step-${row.key}`;
            const isChecked = row.exists || selected.includes(row.key);
            const isOpen = openKey === row.key;
            return (
              <li
                key={row.key}
                className={`rounded-lg border px-3 py-1 ${
                  isChecked && !row.exists
                    ? "border-synergy-light-blue bg-synergy-light-blue/5"
                    : "border-synergy-light-grey"
                }`}
              >
                <div className="flex items-center gap-2">
                  <label
                    htmlFor={id}
                    className={`flex min-h-[44px] min-w-0 flex-1 items-center gap-3 ${
                      row.exists ? "cursor-default" : "cursor-pointer"
                    }`}
                  >
                    {row.exists ? (
                      <>
                        <input
                          id={id}
                          type="checkbox"
                          checked
                          disabled
                          className="sr-only"
                        />
                        <Check
                          aria-hidden="true"
                          className="h-5 w-5 shrink-0 text-green-600"
                        />
                      </>
                    ) : (
                      <input
                        id={id}
                        type="checkbox"
                        checked={isChecked}
                        disabled={isLoading}
                        onChange={() => toggle(row.key)}
                        className="h-5 w-5 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
                      />
                    )}
                    <span className="min-w-0">
                      <span
                        className={`block break-words font-medium ${
                          row.exists ? "text-gray-500" : "text-gray-900"
                        }`}
                      >
                        {row.title}
                        {row.exists && (
                          <span className="font-normal">
                            {" "}
                            {t("· schon da")}
                          </span>
                        )}
                      </span>
                      {!row.exists && !row.proposed && row.hint && (
                        <span className="block text-xs text-gray-500">
                          {row.hint}
                        </span>
                      )}
                    </span>
                  </label>
                  {row.tasks.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`${id}-tasks`}
                      onClick={() => setOpenKey(isOpen ? null : row.key)}
                      className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-gray-600 hover:text-gray-900 ${focusRing}`}
                    >
                      {t(taskCountText(row.tasks.length))}
                      <span className="sr-only">
                        {" "}
                        {t(`von „${row.title}“`)}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-4 w-4 transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  )}
                </div>
                {isOpen && (
                  <ul
                    id={`${id}-tasks`}
                    className="ml-12 list-disc text-sm text-gray-700"
                  >
                    {row.tasks.map((task) => (
                      <li key={task} className="break-words">
                        {task}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </fieldset>

      <button
        type="button"
        disabled={!selected.length || isLoading || isLoadingTemplates}
        onClick={create}
        className={buttonClasses(
          hasSteps ? "secondary" : "primary",
          "mt-3 w-full"
        )}
      >
        {isLoading && (
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
        )}
        {t(createLabel(selected.length, hasSteps))}
      </button>
    </section>
  );
};

export default StepTemplatesPanel;

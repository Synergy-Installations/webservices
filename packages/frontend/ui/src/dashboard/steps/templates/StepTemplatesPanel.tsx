"use client";
import { useMemo, useState } from "react";
import { Check, ChevronDown, ListChecks, Loader2 } from "lucide-react";
import { useApplyStepTemplatesMutation } from "@com.synergy/frontend-backend-dashboard/stepApi";
import {
  compareStepTemplates,
  templateServiceKeysOf,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import {
  appliedText,
  applyLabel,
  badgeText,
  combineHint,
  fitText,
  notCoveredText,
  serviceLabels,
  stepCountText,
  templateErrorText,
} from "./templateDisplay";

export interface StepTemplatesPanelProps {
  submitId: string;
  /** The Anfrage: its answers name the services the templates fit. */
  submit: { data?: unknown; manual?: unknown } | null | undefined;
  /** Titles of the steps the Anfrage has (to see what is there already). */
  stepTitles: string[];
}

/**
 * Vorlagen in the steps of an Anfrage (admins and "Projekte anlegen"):
 * every template compared with the Anfrage — which fits its services, which
 * of its steps are there already — and a button that creates the missing
 * steps. The one that fits best comes first.
 */
export const StepTemplatesPanel = ({
  submitId,
  submit,
  stepTitles,
}: StepTemplatesPanelProps) => {
  const [applyTemplates] = useApplyStepTemplatesMutation();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const serviceKeys = useMemo(() => templateServiceKeysOf(submit), [submit]);
  const comparisons = useMemo(
    () => compareStepTemplates({ serviceKeys, stepTitles }),
    [serviceKeys, stepTitles]
  );
  const hasSteps = stepTitles.length > 0;
  const hint = combineHint(comparisons);

  const apply = async (templateId: string) => {
    if (busyId) return;
    setBusyId(templateId);
    setNotice(null);
    const result = await applyTemplates({
      submitId,
      templateIds: [templateId],
    });
    setBusyId(null);
    setNotice(
      "error" in result
        ? { tone: "error", text: templateErrorText(result.error) }
        : { tone: "success", text: appliedText(result.data.data) }
    );
  };

  return (
    <section
      aria-labelledby="step-templates-title"
      className="rounded-xl border border-synergy-light-grey bg-white p-3"
    >
      <div className="flex items-center gap-2">
        <ListChecks
          aria-hidden="true"
          className="h-5 w-5 shrink-0 text-synergy-light-blue"
        />
        <h3 id="step-templates-title" className="text-base font-bold">
          Vorlagen
        </h3>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {hasSteps
          ? "Vergleichen Sie die Schritte mit einer Vorlage und ergänzen Sie, was fehlt."
          : "Legen Sie die Schritte mit einem Klick aus einer Vorlage an."}
      </p>
      <p className="mt-1 text-xs text-gray-500">
        {serviceKeys.length
          ? `Die Anfrage nennt: ${serviceLabels(serviceKeys).join(", ")}`
          : "Die Anfrage nennt keine Leistung, zu der es eine Vorlage gibt."}
      </p>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={`mt-2 rounded-lg px-3 py-2 text-sm ${
            notice.tone === "error"
              ? "bg-red-50 text-red-700"
              : "bg-green-50 text-green-800"
          }`}
        >
          {notice.text}
        </p>
      )}

      <ul className="mt-3 flex flex-col gap-2">
        {comparisons.map((row) => {
          const { template } = row;
          const badge = badgeText(row);
          const notCovered = notCoveredText(row);
          const isOpen = openId === template.id;
          const isBusy = busyId === template.id;
          return (
            <li
              key={template.id}
              className={`rounded-lg border p-3 ${
                row.recommended
                  ? "border-synergy-light-blue bg-synergy-light-blue/5"
                  : "border-synergy-light-grey"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold leading-tight">
                    {template.title}
                  </p>
                  {template.description && (
                    <p className="text-xs text-gray-500">
                      {template.description}
                    </p>
                  )}
                </div>
                {badge && (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                      row.recommended
                        ? "bg-synergy-light-blue font-semibold text-white"
                        : "bg-gray-100 font-medium text-gray-700"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </div>
              <p
                className={`mt-1 text-xs ${
                  row.fits ? "text-gray-700" : "text-gray-500"
                }`}
              >
                {fitText(row)}
              </p>
              {notCovered && (
                <p className="text-xs text-amber-700">{notCovered}</p>
              )}

              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : template.id)}
                className="mt-2 inline-flex items-center gap-1 text-xs text-gray-600 hover:text-gray-900"
              >
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4 w-4 transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
                {stepCountText(row)}
              </button>
              {isOpen && (
                <ol className="mt-1 flex flex-col gap-0.5 text-sm">
                  {row.steps.map((step) => (
                    <li
                      key={step.title}
                      className={`flex items-start gap-1.5 ${
                        step.exists ? "text-gray-400" : "text-gray-800"
                      }`}
                    >
                      {step.exists ? (
                        <Check
                          aria-label="schon da"
                          className="mt-0.5 h-4 w-4 shrink-0 text-green-600"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gray-400"
                        />
                      )}
                      <span className="min-w-0 break-words">{step.title}</span>
                    </li>
                  ))}
                </ol>
              )}

              <button
                type="button"
                disabled={!row.missingSteps || !!busyId}
                onClick={() => apply(template.id)}
                className={`mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
                  row.recommended || !hasSteps
                    ? "bg-synergy-light-blue text-white hover:opacity-90"
                    : "border border-synergy-light-blue text-synergy-light-blue hover:bg-synergy-light-blue hover:text-white"
                }`}
              >
                {isBusy && (
                  <Loader2
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                )}
                {applyLabel(row, hasSteps)}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default StepTemplatesPanel;

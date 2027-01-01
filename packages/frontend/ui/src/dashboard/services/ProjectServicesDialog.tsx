"use client";

import {
  useGetProjectServicesQuery,
  useSaveProjectServicesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/services";
import type { MissingStep } from "@com.synergy/frontend-backend-dashboard/services/projectView";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { FormIcon } from "../../ownForms/icons";
import { checkClasses } from "../builder/formClasses";
import { answerText } from "../orders/answerText";
import { buttonClasses } from "../shared/page/classes";
import { ModalWindow } from "../shared/page/ModalDialog";
import { useT } from "../shared/language/useT";

const FAILED = "Das hat nicht geklappt. Bitte gleich noch einmal versuchen.";

/**
 * „Leistungen“ of a project: what it is about, and the steps that come with
 * that and are not there yet. Steps are only added, never taken away.
 */
export const ProjectServicesDialog = ({
  submitId,
  onClose,
}: {
  submitId: string;
  onClose: () => void;
}) => {
  const t = useT();
  const first = useGetProjectServicesQuery({ submitId, keys: [] });
  const [picked, setPicked] = useState<string[] | null>(null);
  const stored = first.data?.data.services.map(({ key }) => key) ?? [];
  // What it counts as so far is ticked, too: whoever adds a Wallbox to a
  // photovoltaic project does not mean to take photovoltaics away.
  const assumed = (first.data?.data.assumed ?? []).filter((key) =>
    first.data?.data.choices.some((choice) => choice.key === key)
  );
  const keys = picked ?? (stored.length ? stored : assumed);
  const isSame = keys.join() === stored.join();
  const steps = useGetProjectServicesQuery(
    { submitId, keys },
    { skip: !first.data || !keys.length }
  );
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [save, saving] = useSaveProjectServicesMutation();
  const [problem, setProblem] = useState<string | null>(null);

  const view = first.data?.data;
  const missing = keys.length ? (steps.currentData?.data.steps ?? []) : [];
  // Somebody may have deleted a step of the services that are already there.
  const isTicked = ({ key, proposed, services }: MissingStep) =>
    ticked[key] ??
    (proposed &&
      services.some(
        (service) => !stored.includes(service) && !assumed.includes(service)
      ));
  const chosen = missing.filter(isTicked).map(({ key }) => key);
  const nameOf = (key: string) =>
    view?.choices.find((choice) => choice.key === key)?.name ?? key;

  const submit = async () => {
    setProblem(null);
    const result = await save({ submitId, keys, stepKeys: chosen });
    if ("error" in result) setProblem(answerText(result.error, FAILED));
    else onClose();
  };

  return (
    <ModalWindow title={t("Leistungen des Projekts")} onClose={onClose}>
      {!view ? (
        <p role={first.isError ? "alert" : "status"} className="text-gray-700">
          {t(first.isError ? answerText(first.error, FAILED) : "Wird geladen…")}
        </p>
      ) : (
        <div className="space-y-5">
          <fieldset>
            <legend className="text-sm text-gray-700">
              {t(
                view.services.length || !view.assumed.length
                  ? "Worum geht es? Mehrere sind möglich."
                  : `Bisher zählt das Projekt als „${nameOf(view.assumed[0])}“. Mehrere sind möglich.`
              )}
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {view.choices.map(({ key, name, icon }) => (
                <label
                  key={key}
                  className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-3 text-sm text-gray-900"
                >
                  <input
                    type="checkbox"
                    checked={keys.includes(key)}
                    disabled={!view.mayChange || saving.isLoading}
                    onChange={({ target }) =>
                      setPicked(
                        view.choices
                          .map((choice) => choice.key)
                          .filter((other) =>
                            other === key
                              ? target.checked
                              : keys.includes(other)
                          )
                      )
                    }
                    className={checkClasses}
                  />
                  <FormIcon
                    name={icon}
                    className="h-5 w-5 shrink-0 text-cyan-800"
                  />
                  <span className="min-w-0 break-words">{name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {view.mayChange && keys.length > 0 && (
            // As high as with a few steps: otherwise the window jumps while
            // somebody is ticking, and the next click hits the wrong one.
            <section
              aria-label={t("Schritte, die dazukommen")}
              className="min-h-[17rem]"
            >
              <h3 className="text-sm font-semibold text-gray-900">
                {t("Schritte, die dazukommen")}
              </h3>
              {steps.isFetching ? (
                <p role="status" className="mt-1 text-sm text-gray-600">
                  {t("Wird geladen…")}
                </p>
              ) : steps.isError ? (
                <p role="alert" className="mt-1 text-sm text-red-700">
                  {t(answerText(steps.error, FAILED))}
                </p>
              ) : missing.length ? (
                <ul className="mt-1">
                  {missing.map((step) => (
                    <li key={step.key}>
                      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 py-1 text-sm text-gray-900">
                        <input
                          type="checkbox"
                          checked={isTicked(step)}
                          disabled={saving.isLoading}
                          onChange={({ target }) =>
                            setTicked((before) => ({
                              ...before,
                              [step.key]: target.checked,
                            }))
                          }
                          className={checkClasses}
                        />
                        <span className="min-w-0 break-words">
                          {step.title}
                          {keys.length > 1 &&
                            step.services.length < keys.length && (
                              <span className="block text-gray-600">
                                {step.services.map(nameOf).join(", ")}
                              </span>
                            )}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-gray-700">
                  {t("Es sind schon alle Schritte da.")}
                </p>
              )}
              <p className="mt-1 text-sm text-gray-600">
                {t("Was schon da ist, bleibt, wie es ist.")}
              </p>
            </section>
          )}

          {problem && (
            <p role="alert" className="text-sm text-red-700">
              {t(problem)}
            </p>
          )}
          {view.mayChange && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={
                  saving.isLoading ||
                  steps.isFetching ||
                  (isSame && !chosen.length)
                }
                onClick={() => void submit()}
                className={buttonClasses("primary")}
              >
                {saving.isLoading && (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                )}
                {t("Speichern")}
              </button>
              <button
                type="button"
                onClick={onClose}
                className={buttonClasses("quiet")}
              >
                {t("Abbrechen")}
              </button>
            </div>
          )}
        </div>
      )}
    </ModalWindow>
  );
};

export default ProjectServicesDialog;

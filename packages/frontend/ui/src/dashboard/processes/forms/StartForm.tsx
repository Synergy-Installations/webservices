import {
  WEEKDAYS,
  type Weekday,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import { PROCESS_LIMITS } from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import {
  hasProject,
  inputKeyFor,
  type Process,
  PROCESS_TRIGGERS,
  type ProcessTrigger,
  readProcessTrigger,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import { triggerNeeds } from "@com.synergy/frontend-backend-dashboard/processes/needs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Plus } from "lucide-react";
import { ConditionsEditor } from "../../builder/rules/WhenEditor";
import { SelectField, TextField } from "../../offers/fields";
import { buttonClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";
import type { ProcessChoices } from "../useProcessChoices";
import { Part, useEventOptions } from "./fields";
import { HookBox } from "./HookBox";

const EACH = {
  project: "für ein Projekt",
  company: "für die Firma, ohne Projekt",
} as const;

/** What sets it off: when, for which projects, and what comes along. */
export const StartForm = ({
  process,
  choices,
  errors,
  isStored,
  onChange,
}: {
  process: Process;
  choices: ProcessChoices;
  errors: Record<string, string>;
  isStored: boolean;
  onChange: (part: Partial<Process>) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const events = useEventOptions();
  const { trigger, inputs } = process;
  const change = (next: ProcessTrigger) =>
    onChange({
      trigger: next,
      // Without a project there is nothing to ask about.
      ...(hasProject(next) ? {} : { conditions: [] }),
      ...(next.kind === "webhook" ? {} : { inputs: [] }),
    });
  const changeInput = (index: number, part: Partial<Process["inputs"][0]>) =>
    onChange({
      inputs: inputs.map((old, at) =>
        at === index ? { ...old, ...part } : old
      ),
    });
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <SelectField
          label={t("Wann beginnt er?")}
          value={trigger.kind}
          options={Object.fromEntries(
            (Object.keys(PROCESS_TRIGGERS) as ProcessTrigger["kind"][])
              .filter(
                (kind) =>
                  kind === trigger.kind ||
                  triggerNeeds(readProcessTrigger({ kind })).every(isOn)
              )
              .map((kind) => [kind, t(PROCESS_TRIGGERS[kind])])
          )}
          onChange={(kind) => change(readProcessTrigger({ kind }))}
        />
        {trigger.kind === "event" && (
          <SelectField
            label={t("Was passiert")}
            value={trigger.event}
            options={Object.fromEntries(events)}
            onChange={(event) =>
              change(readProcessTrigger({ kind: "event", event }))
            }
          />
        )}
        {trigger.kind === "manual" && (
          <p className="text-sm text-gray-600">
            {t(
              "Im Projekt steht dann unter „Abläufe“ ein Knopf zum Starten. Wer das Projekt bearbeiten darf, kann ihn drücken."
            )}
          </p>
        )}
        {trigger.kind === "schedule" && (
          <SelectField
            label={t("Wie oft?")}
            value={trigger.every === "day" ? "day" : String(trigger.weekday)}
            options={{
              day: t("jeden Tag"),
              ...Object.fromEntries(
                Object.entries(WEEKDAYS).map(([day, name]) => [
                  day,
                  t(`jeden ${name}`),
                ])
              ),
            }}
            onChange={(value) =>
              change(
                value === "day"
                  ? { ...trigger, every: "day" }
                  : {
                      ...trigger,
                      every: "week",
                      weekday: Number(value) as Weekday,
                    }
              )
            }
          />
        )}
        {(trigger.kind === "schedule" || trigger.kind === "webhook") && (
          <SelectField
            label={t("Wofür?")}
            value={trigger.each}
            options={{
              project: t(
                trigger.kind === "schedule"
                  ? "für jedes offene Projekt"
                  : EACH.project
              ),
              company: t(EACH.company),
            }}
            onChange={(each) =>
              change({
                ...trigger,
                each: each === "company" ? "company" : "project",
              })
            }
          />
        )}
      </div>
      {trigger.kind === "schedule" &&
        trigger.each === "project" &&
        isOn("dataImport") && (
          <p className="text-sm text-gray-600">
            {t("Projekte aus einem Import sind nicht dabei.")}
          </p>
        )}
      {hasProject(trigger) && (
        <Part title={t("Nur wenn (freiwillig, alles muss stimmen)")}>
          <ConditionsEditor
            rule={process}
            choices={choices}
            errors={errors}
            onChange={(conditions) => onChange({ conditions })}
          />
        </Part>
      )}
      {trigger.kind === "webhook" && (
        <>
          <Part title={t("Was das Programm mitschickt (freiwillig)")}>
            <p className="mb-2 text-sm text-gray-600">
              {t(
                "Geben Sie jeder Angabe einen Namen und sagen Sie, wo sie in der Nachricht steht. Sie können sie dann in Texten an das Büro und bei „Je nachdem“ verwenden."
              )}
            </p>
            <ul className="space-y-3">
              {inputs.map((input, index) => (
                <li
                  key={input.key}
                  className="space-y-2 rounded-lg border border-gray-200 p-3"
                >
                  <TextField
                    label={t("Name")}
                    value={input.name}
                    maxLength={PROCESS_LIMITS.option}
                    onChange={(name) => changeInput(index, { name })}
                  />
                  <TextField
                    label={t("Wo steht sie?")}
                    placeholder="data.source"
                    value={input.from}
                    maxLength={120}
                    error={t(errors[`inputs.${index}`])}
                    onChange={(from) => changeInput(index, { from })}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        inputs: inputs.filter((old) => old !== input),
                      })
                    }
                    className={buttonClasses("flush", "!text-red-700")}
                  >
                    {t("Angabe entfernen")}
                  </button>
                </li>
              ))}
            </ul>
            {inputs.length < PROCESS_LIMITS.inputs && (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    inputs: [
                      ...inputs,
                      {
                        key: inputKeyFor(
                          "angabe",
                          inputs.map(({ key }) => key)
                        ),
                        name: "",
                        from: "",
                      },
                    ],
                  })
                }
                className={buttonClasses("secondary", "mt-3")}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("Angabe hinzufügen")}
              </button>
            )}
          </Part>
          <Part title={t("Zugang für das andere Programm")}>
            {trigger.each === "project" && (
              <p className="mb-2 text-sm text-gray-600">
                {t(
                  "Es muss die Kennung des Projekts unter „projekt“ mitschicken. Sie steht in der Adresse der Projektseite."
                )}
              </p>
            )}
            <HookBox
              place={{ kind: "in", processId: process.id }}
              isStored={isStored}
            />
          </Part>
        </>
      )}
    </div>
  );
};

import { useGetFormQuestionsQuery } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import { coreField } from "@com.synergy/frontend-backend-dashboard/forms/coreFields";
import { questionsOf } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  TRADE_GROUP_TITLE,
  TRADE_OPTIONS,
} from "@com.synergy/frontend-backend-dashboard/services/capabilities";
import {
  MEASURE_CORE_FIELDS,
  MEASURE_SOURCES,
  type MeasureSource,
  type Service,
  SERVICE_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/services/definition";
import {
  durationOf,
  isPlant,
} from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import { serviceStarter } from "@com.synergy/frontend-backend-dashboard/services/starters";
import { useCapabilityCatalog } from "../../shared/montage/TeamAssignmentList";
import { checkClasses } from "../builder/formClasses";
import { NumberInput, Pick } from "../builder/rules/RuleInputs";
import { useProjectFields } from "../builder/rules/useProjectFields";
import { Field, TextField } from "../orders/Field";
import { inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const entries = <K extends string>(labels: Record<K, string>) =>
  Object.entries(labels) as [K, string][];
const shown = (value: number) => (value ? String(value).replace(".", ",") : "");

/** Every question for a number: of the own questionnaires, else the start. */
function useNumberQuestions(service: Service): [string, string][] {
  const { isOn } = useFeatures();
  const { data } = useGetFormQuestionsQuery(undefined, {
    skip: !isOn("questionnaires"),
  });
  const { formId, starter } = service.questionnaire;
  const forms = data?.data ?? [];
  const own = forms.filter(({ id }) => id === formId);
  const found = new Map<string, string>();
  for (const question of [
    ...(own.length
      ? own.flatMap(({ questions }) => questions)
      : questionsOf(serviceStarter(starter))),
    ...forms.flatMap(({ questions }) => questions),
  ]) {
    if (question.kind === "number" && !found.has(question.key)) {
      found.set(question.key, question.title || question.key);
    }
  }
  return Array.from(found);
}

/** How big a job is, how long it takes and who can do it. */
export const SizePart = ({
  service,
  error,
  onChange,
}: {
  service: Service;
  error?: string;
  onChange: (part: Partial<Service>) => void;
}) => {
  const t = useT();
  const { measure, duration, capabilities } = service;
  const questions = useNumberQuestions(service);
  const { fields } = useProjectFields();
  const catalog = useCapabilityCatalog();
  const choices: Record<MeasureSource, [string, string][]> = {
    none: [],
    core: MEASURE_CORE_FIELDS.map((key) => [key, t(coreField(key).label)]),
    answer: questions,
    field: fields
      .filter(({ type }) => type === "number")
      .map(({ id, label }) => [id, label]),
  };
  const setMeasure = (part: Partial<Service["measure"]>) =>
    onChange({ measure: { ...measure, ...part } });
  const options = choices[measure.from];
  const isGone = !!measure.key && !options.some(([key]) => key === measure.key);
  const groups = [
    {
      title: t(TRADE_GROUP_TITLE),
      options: TRADE_OPTIONS.map(({ key, title }) => ({
        key,
        title: t(title),
      })),
    },
    ...Array.from(new Set(catalog.map(({ groupTitle }) => groupTitle))).map(
      (title) => ({
        title,
        options: catalog.filter(({ groupTitle }) => groupTitle === title),
      })
    ),
  ];
  const known = groups.flatMap((group) => group.options.map(({ key }) => key));
  const others = capabilities.filter((key) => !known.includes(key));
  return (
    <div className="space-y-6">
      <section aria-label={t("Kennzahl")} className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-900">{t("Kennzahl")}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t("Was sagt, wie groß ein Auftrag ist?")}
            value={measure.label}
            maxLength={SERVICE_LIMITS.name}
            placeholder={t("z. B. Innengeräte")}
            onChange={(label) => setMeasure({ label })}
          />
          <TextField
            label={t("Einheit")}
            value={measure.unit}
            maxLength={SERVICE_LIMITS.unit}
            placeholder={t("z. B. Stück")}
            onChange={(unit) => setMeasure({ unit })}
          />
          <Field label={t("Woher kommt die Zahl?")}>
            <select
              value={measure.from}
              onChange={({ target }) =>
                setMeasure({ from: target.value as MeasureSource, key: "" })
              }
              className={inputClasses}
            >
              {entries(MEASURE_SOURCES).map(([key, name]) => (
                <option key={key} value={key}>
                  {t(name)}
                </option>
              ))}
            </select>
          </Field>
          {measure.from !== "none" && (
            <Field
              label={t("Welche?")}
              hint={
                options.length ? undefined : t("Dafür gibt es noch nichts.")
              }
            >
              <select
                value={measure.key}
                onChange={({ target }) => setMeasure({ key: target.value })}
                className={inputClasses}
              >
                <option value="">{t("Bitte wählen")}</option>
                {isGone && (
                  <option value={measure.key}>{t("Gibt es nicht mehr")}</option>
                )}
                {options.map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </section>

      <section aria-label={t("Dauer")} className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-900">{t("Dauer")}</h3>
        {isPlant(service) && !durationOf(service, null) && (
          <p className="text-sm text-gray-600">
            {t(
              "Ohne Stunden rechnet der Montagekalender nach der Leistung in kWp und der Zahl der Teams."
            )}
          </p>
        )}
        <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-gray-900">
          <div>
            <p className="mb-1 font-medium">{t("Für jeden Auftrag")}</p>
            <NumberInput
              label={t("Stunden für jeden Auftrag")}
              text={shown(duration.baseHours)}
              unit={t("Stunden")}
              read={readNumber}
              onChange={(baseHours) =>
                onChange({ duration: { ...duration, baseHours } })
              }
            />
          </div>
          <div>
            <p className="mb-1 font-medium">
              {measure.unit
                ? t(`Dazu je ${measure.unit}`)
                : t("Dazu je Einheit")}
            </p>
            <NumberInput
              label={t("Stunden je Einheit")}
              text={shown(duration.hoursPerUnit)}
              unit={t("Stunden")}
              read={readNumber}
              onChange={(hoursPerUnit) =>
                onChange({ duration: { ...duration, hoursPerUnit } })
              }
            />
          </div>
          <div>
            <p className="mb-1 font-medium">{t("Mit")}</p>
            <Pick
              label={t("Personen")}
              value={duration.people}
              options={Array.from(
                { length: Math.max(12, duration.people) },
                (_, index) =>
                  [
                    index + 1,
                    t(index ? `${index + 1} Personen` : "1 Person"),
                  ] as const
              )}
              onChange={(people) =>
                onChange({ duration: { ...duration, people } })
              }
            />
          </div>
        </div>
      </section>

      <section aria-label={t("Fähigkeiten")}>
        <h3 className="text-sm font-semibold text-gray-900">
          {t("Was muss das Team können?")}
        </h3>
        {groups.map((group) => (
          <fieldset key={group.title} className="mt-3">
            <legend className="text-sm text-gray-600">{group.title}</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {group.options.map(({ key, title }) => (
                <label
                  key={key}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
                >
                  <input
                    type="checkbox"
                    checked={capabilities.includes(key)}
                    onChange={({ target }) =>
                      onChange({
                        capabilities: target.checked
                          ? [...capabilities, key]
                          : capabilities.filter((other) => other !== key),
                      })
                    }
                    className={checkClasses}
                  />
                  {title}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {others.length > 0 && (
          <p className="mt-2 text-sm text-gray-600">
            {t("Dazu:")} {others.join(", ")}
          </p>
        )}
      </section>
    </div>
  );
};

export default SizePart;

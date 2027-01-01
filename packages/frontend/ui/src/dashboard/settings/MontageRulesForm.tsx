"use client";

import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  useGetMontageSettingsQuery,
  useSaveMontageSettingsMutation,
} from "@com.synergy/frontend-backend-dashboard/api/settings";
import type { MontageConfig } from "@com.synergy/frontend-backend-dashboard/montageConfig";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  daysBetween,
  formatPeriod,
  groupDays,
  HOURS_PER_DAY,
  MAX_CLOSED_DAYS,
  MAX_DURATION_RULES,
  MONTAGE_NUMBERS,
  MontageNumber,
  parseMontageSettings,
  WEEKDAY_NAMES,
} from "@com.synergy/frontend-backend-dashboard/montageSettingsForm";
import { Card } from "../shared/page/Card";
import { buttonClasses, focusRing, inputClasses } from "../shared/page/classes";
import { Switch } from "../shared/page/Switch";
import { NumberInput } from "./NumberInput";
import { SaveRow } from "./SaveRow";
import {
  SurchargesCard,
  SurchargesDraft,
  surchargesDraftOf,
} from "./SurchargesCard";
import { SettingsLoading } from "./SettingsLoading";
import {
  FIELDS_WRONG,
  SettingsProblem,
  settingsProblem,
} from "./settingsProblem";
import { useT } from "../shared/language/useT";

/** The Regelwerk as it is typed: numbers stay text until they are saved. */
interface RulesDraft extends Record<MontageNumber, string> {
  workingWeekdays: number[];
  durationRules: { maxKwp: string; daysPerTeam: string }[];
  surcharges: SurchargesDraft;
  twoTeamHalving: boolean;
  hoursPerDay: string;
  additionalNonWorkingDays: string[];
}

const typed = (value: number) => String(value).replace(".", ",");
const NUMBER_NAMES = Object.keys(MONTAGE_NUMBERS) as MontageNumber[];

const draftOf = (config: MontageConfig): RulesDraft => ({
  workingWeekdays: [...config.workingWeekdays].sort((a, b) => a - b),
  durationRules: config.durationRules.map((rule) => ({
    maxKwp: rule.maxKwp === null ? "" : typed(rule.maxKwp),
    daysPerTeam: typed(rule.daysPerTeam),
  })),
  surcharges: surchargesDraftOf(config.surcharges),
  twoTeamHalving: config.twoTeamHalving,
  hoursPerDay: typed(config.hoursPerDay),
  additionalNonWorkingDays: [...config.additionalNonWorkingDays].sort(),
  ...(Object.fromEntries(
    NUMBER_NAMES.map((name) => [name, typed(config[name])])
  ) as Record<MontageNumber, string>),
});

/** „Montagekalender“: the rules new bookings follow. */
export const MontageRulesForm = () => {
  const query = useGetMontageSettingsQuery();
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  return <RulesForm stored={data.value} standard={data.standard} />;
};

const RulesForm = ({
  stored,
  standard,
}: {
  stored: MontageConfig;
  standard: MontageConfig;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveMontageSettingsMutation();
  const [draft, setDraft] = useState<RulesDraft>(() => draftOf(stored));
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const halvingId = useId();
  const { isOn } = useFeatures();

  const change = (next: Partial<RulesDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setIsSaved(false);
  };
  const setRule = (
    index: number,
    next: Partial<RulesDraft["durationRules"][number]>
  ) =>
    change({
      durationRules: draft.durationRules.map((rule, at) =>
        at === index ? { ...rule, ...next } : rule
      ),
    });

  const submit = async () => {
    const parsed = parseMontageSettings(draft);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save(parsed.value);
    if ("error" in result) {
      setProblem(settingsProblem(result.error));
      return;
    }
    setDraft(draftOf(result.data!.data.value));
    setIsSaved(true);
  };

  const errors = problem?.fields ?? {};
  // The closures stay: they are dates of this company, no rule.
  const standardDraft: RulesDraft = {
    ...draftOf(standard),
    additionalNonWorkingDays: draft.additionalNonWorkingDays,
  };
  const isStandard = JSON.stringify(draft) === JSON.stringify(standardDraft);
  const numberInput = (name: MontageNumber, help?: string) => (
    <NumberInput
      label={t(MONTAGE_NUMBERS[name].label)}
      unit={t(MONTAGE_NUMBERS[name].unit)}
      help={t(help)}
      value={draft[name]}
      error={t(errors[name])}
      onChange={(value) =>
        change({ [name]: value } as unknown as Partial<RulesDraft>)
      }
    />
  );

  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-gray-600">
        {t(
          "Bestehende Termine ändern sich dadurch nicht, die neuen Regeln gelten für neue Buchungen."
        )}
      </p>
      <div className="flex flex-col gap-4">
        <Card title={t("Arbeitstage")}>
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_NAMES.map((name, index) => {
              const day = index + 1;
              const isOn = draft.workingWeekdays.includes(day);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={isOn}
                  onClick={() =>
                    change({
                      workingWeekdays: isOn
                        ? draft.workingWeekdays.filter((entry) => entry !== day)
                        : [...draft.workingWeekdays, day].sort((a, b) => a - b),
                    })
                  }
                  className={`h-11 w-11 rounded-lg border text-sm font-medium ${focusRing} ${
                    isOn
                      ? "border-cyan-700 bg-cyan-700 text-white"
                      : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                  }`}
                >
                  {t(name)}
                </button>
              );
            })}
          </div>
          <FieldError text={t(errors.workingWeekdays)} />
          <p className="mt-2 text-sm text-gray-600">
            {t("Feiertage in Österreich sind immer frei.")}
          </p>
        </Card>

        <Card title={t("Dauer der Montage")}>
          <p className="mb-3 text-sm text-gray-600">
            {t("Arbeitstage für ein Team, nach Größe der Anlage.")}
          </p>
          <ul className="flex flex-col gap-2">
            {draft.durationRules.map((rule, index) => {
              const isLast = index === draft.durationRules.length - 1;
              const previous = draft.durationRules[index - 1]?.maxKwp;
              const size = t(
                isLast
                  ? previous
                    ? `ab ${previous} kWp`
                    : "jede Größe"
                  : `Zeile ${index + 1}`
              );
              return (
                <li
                  key={index}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-900"
                >
                  {isLast ? (
                    <span className="w-44">{size}</span>
                  ) : (
                    <label className="flex w-44 items-center gap-2">
                      {t("unter")}
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={t(`Größe in kWp, ${size}`)}
                        value={rule.maxKwp}
                        onChange={(event) =>
                          setRule(index, { maxKwp: event.target.value })
                        }
                        className={`${inputClasses} !w-20 text-right`}
                      />
                      {t("kWp")}
                    </label>
                  )}
                  <label className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={t(`Arbeitstage, ${size}`)}
                      value={rule.daysPerTeam}
                      onChange={(event) =>
                        setRule(index, { daysPerTeam: event.target.value })
                      }
                      className={`${inputClasses} !w-16 text-right`}
                    />
                    {t("Tage")}
                  </label>
                  {!isLast && (
                    <button
                      type="button"
                      aria-label={t(`${size} entfernen`)}
                      onClick={() =>
                        change({
                          durationRules: draft.durationRules.filter(
                            (_, at) => at !== index
                          ),
                        })
                      }
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <FieldError text={t(errors.durationRules)} />
          {draft.durationRules.length < MAX_DURATION_RULES && (
            <button
              type="button"
              onClick={() => {
                const rules = [...draft.durationRules];
                rules.splice(rules.length - 1, 0, {
                  maxKwp: "",
                  daysPerTeam: "",
                });
                change({ durationRules: rules });
              }}
              className={buttonClasses("flush", "mt-1")}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("Größe hinzufügen")}
            </button>
          )}
          <div className="mt-2 flex items-center justify-between gap-3 border-t border-gray-100 pt-2">
            <p id={halvingId} className="text-sm text-gray-900">
              {t("Zwei Teams brauchen halb so lang")}
            </p>
            <Switch
              on={draft.twoTeamHalving}
              onChange={(twoTeamHalving) => change({ twoTeamHalving })}
              labelledBy={halvingId}
            />
          </div>
          <div className="mt-2">
            {numberInput(
              "bufferDays",
              t("Reserve, die jeder Termin dazubekommt.")
            )}
          </div>
          {(isOn("services") || errors.hoursPerDay) && (
            <div className="mt-2">
              <NumberInput
                label={t(HOURS_PER_DAY.label)}
                unit={t(HOURS_PER_DAY.unit)}
                help={t(
                  "So werden aus den Stunden Ihrer Leistungen ganze Arbeitstage. Die Stunden stehen bei jeder Leistung unter „Größe und Team“."
                )}
                value={draft.hoursPerDay}
                error={t(errors.hoursPerDay)}
                onChange={(hoursPerDay) => change({ hoursPerDay })}
              />
            </div>
          )}
        </Card>

        {(isOn("complexityDuration") || errors.surcharges) && (
          <SurchargesCard
            draft={draft.surcharges}
            error={t(errors.surcharges)}
            onChange={(surcharges) => change({ surcharges })}
          />
        )}

        <Card title={t("Buchen")}>
          <div className="flex flex-col gap-3">
            {numberInput(
              "leadBaseWeeks",
              t("So viel Zeit liegt mindestens zwischen Buchung und Montage.")
            )}
            {numberInput("leadHeavyWeeks")}
            {numberInput(
              "horizonDays",
              t("Spätere Tage werden nicht angeboten.")
            )}
            {numberInput(
              "holdTtlMinutes",
              t(
                "Solange jemand gerade bucht, bekommt niemand anderer dieselben Tage."
              )
            )}
          </div>
        </Card>

        <ClosuresCard
          days={draft.additionalNonWorkingDays}
          error={t(errors.additionalNonWorkingDays)}
          onChange={(additionalNonWorkingDays) =>
            change({ additionalNonWorkingDays })
          }
        />
      </div>

      <SaveRow
        isDirty={JSON.stringify(draft) !== JSON.stringify(draftOf(stored))}
        isSaving={isLoading}
        isSaved={isSaved}
        problem={t(problem?.message ?? null)}
        onSave={submit}
        onDiscard={() => {
          setDraft(draftOf(stored));
          setProblem(null);
        }}
      >
        {!isStandard && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => {
              setProblem(null);
              change(standardDraft);
            }}
            className={buttonClasses("quiet")}
          >
            {t("Auf Standard zurücksetzen")}
          </button>
        )}
      </SaveRow>
    </>
  );
};

const FieldError = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" className="mt-2 text-sm text-red-700">
      {text}
    </p>
  ) : null;

/** Days on which nobody works, entered and shown as periods. */
const ClosuresCard = ({
  days,
  error,
  onChange,
}: {
  days: string[];
  error?: string;
  onChange: (days: string[]) => void;
}) => {
  const t = useT();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [hint, setHint] = useState<string | null>(null);

  const add = () => {
    const added = daysBetween(from, to || from);
    if (!added.length) {
      setHint(
        from
          ? "Der letzte Tag liegt vor dem ersten, oder der Zeitraum ist zu lang."
          : "Bitte den ersten Tag auswählen."
      );
      return;
    }
    const all = Array.from(new Set([...days, ...added])).sort();
    if (all.length > MAX_CLOSED_DAYS) {
      setHint(`Es sind höchstens ${MAX_CLOSED_DAYS} freie Tage möglich.`);
      return;
    }
    onChange(all);
    setFrom("");
    setTo("");
    setHint(null);
  };

  return (
    <Card title={t("Betriebsurlaub")}>
      {days.length === 0 ? (
        <p className="mb-3 text-sm text-gray-600">
          {t("Keine freien Tage eingetragen.")}
        </p>
      ) : (
        <ul className="!mb-3 divide-y divide-gray-100">
          {groupDays(days).map((period) => (
            <li
              key={period.from}
              className="flex items-center justify-between gap-3 text-sm text-gray-900"
            >
              {formatPeriod(period)}
              <button
                type="button"
                aria-label={t(`${formatPeriod(period)} entfernen`)}
                onClick={() =>
                  onChange(
                    days.filter((day) => day < period.from || day > period.to)
                  )
                }
                className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-gray-900">
          <span className="mb-1 block">{t("Erster Tag")}</span>
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={`${inputClasses} !w-44`}
          />
        </label>
        <label className="text-sm text-gray-900">
          <span className="mb-1 block">{t("Letzter Tag")}</span>
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            className={`${inputClasses} !w-44`}
          />
        </label>
        <button
          type="button"
          onClick={add}
          className={buttonClasses("secondary")}
        >
          {t("Hinzufügen")}
        </button>
      </div>
      <FieldError text={t(hint) ?? error} />
    </Card>
  );
};

export default MontageRulesForm;

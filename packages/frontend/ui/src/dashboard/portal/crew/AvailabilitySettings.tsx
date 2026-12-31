"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  type OwnAvailability,
  useGetAvailabilityQuery,
  useSaveAvailabilityMutation,
} from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import {
  type Availability,
  parseAvailability,
  WEEKDAYS,
} from "@com.synergy/frontend-backend-dashboard/portal/availability";
import {
  ActionButton,
  CheckField,
  ProblemText,
  QueryState,
  TextField,
} from "../../offers/fields";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { DayStrip } from "./DayStrip";
import { QualificationsCard } from "./QualificationsCard";
import { useT } from "../../shared/language/useT";

/** As typed: an empty field is no number yet. */
interface Draft {
  week: string[];
  exceptions: { from: string; to: string; crews: string }[];
  isShared: boolean;
}
const draftOf = (value: Availability): Draft => ({
  week: value.week.map(String),
  exceptions: value.exceptions.map((entry) => ({
    ...entry,
    crews: String(entry.crews),
  })),
  isShared: value.isShared,
});
const count = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : -1);

const Form = ({ stored }: { stored: OwnAvailability }) => {
  const t = useT();
  const [save, { isLoading }] = useSaveAvailabilityMutation();
  const [draft, setDraft] = useState(() => draftOf(stored));
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const change = (next: Partial<Draft>) => {
    setIsSaved(false);
    setDraft((current) => ({ ...current, ...next }));
  };
  const setException = (
    index: number,
    next: Partial<Draft["exceptions"][number]>
  ) =>
    change({
      exceptions: draft.exceptions.map((entry, i) =>
        i === index ? { ...entry, ...next } : entry
      ),
    });

  const submit = async () => {
    const parsed = parseAvailability({
      week: draft.week.map(count),
      exceptions: draft.exceptions.map((entry) => ({
        ...entry,
        crews: count(entry.crews),
      })),
      isShared: draft.isShared,
    });
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save(parsed.value);
    if ("error" in result) setProblem(settingsProblem(result.error));
    else setIsSaved(true);
  };

  return (
    <>
      <Card title={t("Wie viele Leute haben Sie?")}>
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
          {WEEKDAYS.map((name, day) => (
            <TextField
              key={name}
              label={t(name)}
              numeric
              value={draft.week[day]}
              onChange={(value) =>
                change({
                  week: draft.week.map((old, i) => (i === day ? value : old)),
                })
              }
            />
          ))}
        </div>
        <ProblemText className="mt-1">{problem?.fields.week}</ProblemText>

        <h3 className="mt-5 text-sm font-semibold text-gray-900">
          {t("Urlaub und andere Tage")}
        </h3>
        <ul className="mt-2 space-y-3">
          {draft.exceptions.map((entry, index) => (
            <li
              key={index}
              className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_6rem_auto]"
            >
              <TextField
                label={t("Von")}
                type="date"
                value={entry.from}
                onChange={(from) => setException(index, { from })}
              />
              <TextField
                label={t("Bis")}
                type="date"
                value={entry.to}
                onChange={(to) => setException(index, { to })}
              />
              <TextField
                label={t("Leute")}
                numeric
                value={entry.crews}
                onChange={(crews) => setException(index, { crews })}
              />
              <ActionButton
                variant="quiet"
                icon={Trash2}
                onClick={() =>
                  change({
                    exceptions: draft.exceptions.filter((_, i) => i !== index),
                  })
                }
              >
                {t("Entfernen")}
              </ActionButton>
            </li>
          ))}
        </ul>
        <ProblemText className="mt-1">{problem?.fields.exceptions}</ProblemText>
        <ActionButton
          icon={Plus}
          className="mt-3"
          onClick={() =>
            change({
              exceptions: [
                ...draft.exceptions,
                { from: "", to: "", crews: "0" },
              ],
            })
          }
        >
          {t("Zeitraum hinzufügen")}
        </ActionButton>

        <div className="mt-4">
          <CheckField
            label={t("Auftraggeber sehen, wann Sie Zeit haben")}
            help={t(
              "Nur Firmen, für die Sie schon gearbeitet haben, und nur „frei“, „teilweise“ oder „voll“."
            )}
            checked={draft.isShared}
            onChange={(isShared) => change({ isShared })}
          />
        </div>
        <ProblemText className="mt-2">{t(problem?.message)}</ProblemText>
        <div className="mt-3 flex items-center gap-3">
          <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
            {t("Speichern")}
          </ActionButton>
          <span role="status" className="text-sm text-gray-600">
            {isSaved && t("Gespeichert")}
          </span>
        </div>
      </Card>
      <Card title={t("So sehen es Ihre Auftraggeber")}>
        {stored.isShared ? (
          <DayStrip days={stored.days} />
        ) : (
          <p className="text-sm text-gray-600">
            {t("Sie sehen im Moment nichts.")}
          </p>
        )}
      </Card>
    </>
  );
};

/** „Verfügbarkeit“ on the settings page: people, holidays and proofs. */
export const AvailabilitySettings = () => {
  const t = useT();
  const query = useGetAvailabilityQuery();
  return (
    <div className="space-y-4">
      {query.data ? (
        <Form stored={query.data.data} />
      ) : (
        <QueryState
          query={query}
          failed={t("Die Verfügbarkeit konnte nicht geladen werden.")}
        />
      )}
      <QualificationsCard />
    </div>
  );
};

export default AvailabilitySettings;

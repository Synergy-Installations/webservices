"use client";

import {
  useGetOwnNoticesQuery,
  useSaveOwnNoticesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/notices";
import {
  type NoticeSettings,
  type QuietHours,
  type Rhythm,
  RHYTHMS,
  UPDATE_CHOICES,
  type UpdateChoice,
  WEEKDAYS,
} from "@com.synergy/frontend-backend-dashboard/daily/notices";
import { useState } from "react";
import {
  ActionButton,
  CheckField,
  QueryState,
  SelectField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { SaveRow } from "../settings/SaveRow";
import { Card } from "../shared/page/Card";
import { OccasionList } from "./OccasionList";
import { useT } from "../shared/language/useT";

const HOURS = Object.fromEntries(
  Array.from({ length: 24 }, (_, hour) => [String(hour), `${hour} Uhr`])
);
const USUAL_NIGHT: QuietHours = { from: 19, to: 6, weekend: false };

/** „Mitteilungen“ of a person: about what, how, and when not. */
export const OwnNotices = () => {
  const t = useT();
  const query = useGetOwnNoticesQuery();
  const [save, saving] = useSaveOwnNoticesMutation();
  const [draft, setDraft] = useState<NoticeSettings | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const own = query.data?.data;
  if (!own) {
    return (
      <QueryState
        query={query}
        failed={t("Die Einstellungen konnten nicht geladen werden.")}
      />
    );
  }
  const settings = draft ?? own.settings;
  const set = (change: Partial<NoticeSettings>) => {
    setDraft({ ...settings, ...change });
    setIsSaved(false);
  };
  const { quiet } = settings;
  const setQuiet = (change: Partial<QuietHours>) =>
    set({ quiet: { ...(quiet ?? USUAL_NIGHT), ...change } });
  const muted = own.muted.filter(({ id }) => settings.muted.includes(id));

  return (
    <div className="space-y-6">
      {own.updates && (
        <Card title={t("Neues aus Ihrem Projekt")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["mail", "Als E-Mail"],
                ["app", "In der App"],
              ] as const
            ).map(([way, label]) => (
              <SelectField
                key={way}
                label={t(label)}
                options={t.all(UPDATE_CHOICES)}
                value={settings.updates[way] ?? own.updates?.[way] ?? "weekly"}
                onChange={(choice) =>
                  set({
                    updates: {
                      ...settings.updates,
                      [way]: choice as UpdateChoice,
                    },
                  })
                }
              />
            ))}
          </div>
          <p className="mt-2 text-sm text-gray-600">
            {t("Was wir von Ihnen brauchen, erfahren Sie immer sofort.")}
          </p>
        </Card>
      )}
      <Card title={t("Worüber und wie")}>
        <OccasionList
          occasions={own.occasions}
          choices={settings.choices}
          standards={own.standards}
          onChange={(choices) => set({ choices })}
        />
      </Card>
      <Card title={t("Wann")}>
        <div className="space-y-4">
          <SelectField
            label={t("Gesammelte E-Mails kommen")}
            options={t.all(RHYTHMS)}
            value={settings.rhythm}
            help={t(
              settings.rhythm === "daily"
                ? `Um ${own.digest.hour} Uhr. Was Sie schon gelesen haben, ist nicht mehr dabei.`
                : `Am ${WEEKDAYS[own.digest.day]} um ${own.digest.hour} Uhr. Was Sie schon gelesen haben, ist nicht mehr dabei.`
            )}
            onChange={(rhythm) => set({ rhythm: rhythm as Rhythm })}
          />
          <CheckField
            label={t("Ruhezeit")}
            help={t(
              "In dieser Zeit kommt keine E-Mail. Was sich ansammelt, kommt danach in einer."
            )}
            checked={!!quiet}
            onChange={(isOn) => set({ quiet: isOn ? USUAL_NIGHT : null })}
          />
          {quiet && (
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label={t("Von")}
                options={t.all(HOURS)}
                value={String(quiet.from)}
                onChange={(from) => setQuiet({ from: Number(from) })}
              />
              <SelectField
                label={t("Bis")}
                options={t.all(HOURS)}
                value={String(quiet.to)}
                onChange={(to) => setQuiet({ to: Number(to) })}
              />
              <CheckField
                label={t("Auch das ganze Wochenende")}
                checked={quiet.weekend}
                onChange={(weekend) => setQuiet({ weekend })}
              />
            </div>
          )}
        </div>
      </Card>
      {muted.length > 0 && (
        <Card title={t("Stumme Projekte")}>
          <ul className="divide-y divide-gray-100">
            {muted.map(({ id, name }) => (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm text-gray-900"
              >
                <span className="min-w-0 break-words">{name}</span>
                <ActionButton
                  variant="quiet"
                  onClick={() =>
                    set({
                      muted: settings.muted.filter((other) => other !== id),
                    })
                  }
                >
                  {t("Wieder melden")}
                </ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <SaveRow
        isDirty={
          !!draft && JSON.stringify(draft) !== JSON.stringify(own.settings)
        }
        isSaving={saving.isLoading}
        isSaved={isSaved}
        problem={t(problem)}
        onSave={async () => {
          setProblem(null);
          const answer = await save(settings);
          if ("error" in answer) {
            setProblem(problemOf(answer.error).message);
            return;
          }
          setDraft(null);
          setIsSaved(true);
        }}
        onDiscard={() => {
          setDraft(null);
          setProblem(null);
        }}
      />
    </div>
  );
};

export default OwnNotices;

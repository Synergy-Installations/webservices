"use client";

import { Check, ListChecks } from "lucide-react";
import { useState } from "react";
import {
  useGetWeeklyCheckQuery,
  useNoteCheckEntryMutation,
  useShowCheckEntryMutation,
} from "@com.synergy/frontend-backend-dashboard/api/weeklyCheck";
import {
  CHECK_RULES,
  CheckEntry,
  CheckRule,
  HiddenEntry,
} from "@com.synergy/frontend-backend-dashboard/closing/weeklyCheck";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  ProblemText,
  Question,
  QueryState,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { FeatureGate } from "../platform/FeatureGate";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { useT } from "../shared/language/useT";

const inDays = (days: number): string =>
  todayInVienna(new Date(Date.now() + days * 86_400_000));

const EntryText = ({ entry }: { entry: CheckEntry }) => {
  const t = useT();
  return (
    <span className="min-w-0 flex-1 basis-60 text-sm">
      <Link
        href={entry.path}
        className={`inline-block break-words py-1 font-medium ${linkClasses}`}
      >
        {entry.title}
      </Link>
      <span className="block break-words text-gray-600">{t(entry.text)}</span>
    </span>
  );
};

const OpenEntry = ({ entry }: { entry: CheckEntry }) => {
  const t = useT();
  const [note, { isLoading, error }] = useNoteCheckEntryMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [until, setUntil] = useState(() => inDays(14));
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <EntryText entry={entry} />
        <span className="flex flex-wrap items-center gap-1">
          <ActionButton
            icon={Check}
            isBusy={isLoading && !isAsking}
            disabled={isLoading}
            onClick={() => note({ key: entry.key, kind: "done" })}
          >
            {t("Erledigt")}
            <span className="sr-only">: {entry.title}</span>
          </ActionButton>
          <ActionButton
            variant="quiet"
            disabled={isLoading || isAsking}
            onClick={() => setIsAsking(true)}
          >
            {t("Ignorieren bis …")}
          </ActionButton>
        </span>
      </div>
      {isAsking && (
        <div className="mt-2">
          <Question
            confirm={t("Ausblenden")}
            isBusy={isLoading}
            onConfirm={() => note({ key: entry.key, kind: "ignore", until })}
            onCancel={() => setIsAsking(false)}
          >
            <TextField
              label={t("Ausblenden bis")}
              type="date"
              value={until}
              onChange={setUntil}
            />
          </Question>
        </div>
      )}
      <ProblemText className="mt-2">
        {t(error && problemOf(error).message)}
      </ProblemText>
    </li>
  );
};

const Hidden = ({ entries }: { entries: HiddenEntry[] }) => {
  const t = useT();
  const [show, { isLoading, error, originalArgs }] =
    useShowCheckEntryMutation();
  return (
    <details className="text-sm text-gray-900">
      <summary className="flex min-h-[44px] cursor-pointer items-center text-gray-600">
        {t(`Ausgeblendet (${entries.length})`)}
      </summary>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white !px-4">
        {entries.map((entry) => (
          <li
            key={entry.key}
            className="flex flex-wrap items-center justify-between gap-x-4 py-2"
          >
            <EntryText
              entry={{
                ...entry,
                text: t(
                  `${CHECK_RULES[entry.rule]} – ${entry.kind === "done" ? "erledigt" : `ignoriert bis ${formatDay(entry.until ?? "")}`}`
                ),
              }}
            />
            <ActionButton
              variant="quiet"
              isBusy={isLoading && originalArgs?.key === entry.key}
              disabled={isLoading}
              onClick={() => show({ key: entry.key })}
            >
              {t("Wieder zeigen")}
              <span className="sr-only">: {entry.title}</span>
            </ActionButton>
          </li>
        ))}
      </ul>
      <ProblemText className="mt-2">
        {t(error && problemOf(error).message)}
      </ProblemText>
    </details>
  );
};

const WeeklyCheck = () => {
  const t = useT();
  const query = useGetWeeklyCheckQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const { weekday } = useFeatures().configOf("weeklyCheck");
  const check = query.data?.data;
  if (!check) {
    return (
      <QueryState
        query={query}
        failed={t("Die Prüfliste konnte nicht geladen werden.")}
      />
    );
  }
  const day = new Date(
    Date.UTC(2027, 7, 1 + Number(weekday))
  ).toLocaleDateString("de-AT", { weekday: "long", timeZone: "UTC" });
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        {t(
          `Was liegen geblieben ist. Jeden ${day} kommt die Liste auch per E-Mail, solange etwas offen ist.`
        )}
      </p>
      {check.open.length === 0 && (
        <EmptyState icon={ListChecks} title={t("Alles erledigt")}>
          {t("Im Moment ist nichts liegen geblieben.")}
        </EmptyState>
      )}
      {(Object.keys(CHECK_RULES) as CheckRule[]).map((rule) => {
        const entries = check.open.filter((entry) => entry.rule === rule);
        return entries.length ? (
          <Card
            key={rule}
            title={`${t(CHECK_RULES[rule])} (${entries.length})`}
          >
            <ul className="divide-y divide-gray-100">
              {entries.map((entry) => (
                <OpenEntry key={entry.key} entry={entry} />
              ))}
            </ul>
          </Card>
        ) : null;
      })}
      {check.hidden.length > 0 && <Hidden entries={check.hidden} />}
    </div>
  );
};

/** „Prüfliste“: what was left lying, for the office. */
export const WeeklyCheckPage = () => {
  const t = useT();
  return (
    <PageShell title={t("Prüfliste")}>
      <FeatureGate
        feature="weeklyCheck"
        allowed={(access) => access.canSearchUsers}
      >
        <WeeklyCheck />
      </FeatureGate>
    </PageShell>
  );
};

export default WeeklyCheckPage;

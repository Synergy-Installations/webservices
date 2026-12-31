"use client";

import { useState } from "react";
import {
  useEndSupportAccessMutation,
  useGetSupportAccessQuery,
  useGrantSupportAccessMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companies";
import {
  formatUntil,
  SUPPORT_DAYS,
  SUPPORT_LEVELS,
  type SupportDays,
  type SupportLevel,
} from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, Choice, ProblemText } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { SettingsLoading } from "./SettingsLoading";
import { settingsProblem } from "./settingsProblem";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

const FAILED =
  "Das hat nicht geklappt. Bitte versuchen Sie es gleich noch einmal.";

const dayName = (days: SupportDays) => (days === 1 ? "1 Tag" : `${days} Tage`);

/** „Zugang für Hilfe“: lets SYNERGIE in for a few days, and out again. */
export const SupportSettings = () => {
  const t = useT();
  const query = useGetSupportAccessQuery();
  const [grant, { isLoading: isGranting }] = useGrantSupportAccessMutation();
  const [end, { isLoading: isEnding }] = useEndSupportAccessMutation();
  const [days, setDays] = useState<SupportDays>(1);
  const [level, setLevel] = useState<SupportLevel>("read");
  const [problem, setProblem] = useState<string | null>(null);
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  const { running } = data;
  const before = data.before.filter(({ id }) => id !== running?.id);

  const doIt = async (change: PromiseLike<object>) => {
    setProblem(null);
    const result = (await change) as { error?: unknown };
    if (result.error) setProblem(settingsProblem(result.error, FAILED).message);
  };

  return (
    <div className="flex flex-col gap-4">
      {running ? (
        <Card title={t("SYNERGIE hat gerade Zugang")} highlight>
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-900">
            <StatusBadge tone={running.level === "write" ? "warning" : "info"}>
              {t(SUPPORT_LEVELS[running.level].label)}
            </StatusBadge>
            <span>{t(`bis ${formatUntil(running.until)}`)}</span>
          </div>
          <p className="mt-3 max-w-prose text-sm text-gray-600">
            {t(
              "Danach endet der Zugang von selbst. Sie können ihn auch jetzt gleich beenden."
            )}
          </p>
          <ProblemText className="mt-3">{t(problem)}</ProblemText>
          <div className="mt-4">
            <ActionButton
              variant="danger"
              isBusy={isEnding}
              onClick={() => doIt(end())}
            >
              {t("Zugang beenden")}
            </ActionButton>
          </div>
        </Card>
      ) : (
        <Card title={t("Zugang geben")}>
          <p className="mb-2 text-sm font-medium text-gray-900">
            {t("Wie lange?")}
          </p>
          <Choice
            label={t("Wie lange?")}
            options={
              Object.fromEntries(
                SUPPORT_DAYS.map((entry) => [entry, t(dayName(entry))])
              ) as Record<`${SupportDays}`, string>
            }
            value={`${days}` as `${SupportDays}`}
            onChange={(value) => setDays(Number(value) as SupportDays)}
          />
          <p className="mb-2 mt-4 text-sm font-medium text-gray-900">
            {t("Was darf SYNERGIE?")}
          </p>
          <Choice
            label={t("Was darf SYNERGIE?")}
            options={t.all({
              read: SUPPORT_LEVELS.read.label,
              write: SUPPORT_LEVELS.write.label,
            })}
            value={level}
            onChange={setLevel}
          />
          <p className="mt-2 max-w-prose text-sm text-gray-600">
            {t(SUPPORT_LEVELS[level].help)}
          </p>
          <ProblemText className="mt-3">{t(problem)}</ProblemText>
          <div className="mt-4">
            <ActionButton
              variant="primary"
              isBusy={isGranting}
              onClick={() => doIt(grant({ days, level }))}
            >
              {t(`Zugang für ${t(dayName(days))} geben`)}
            </ActionButton>
          </div>
        </Card>
      )}
      <p className="max-w-prose text-sm text-gray-600">
        {inParts(
          t(
            "Ohne Ihren Zugang sieht SYNERGIE Ihre Projekte, Nachrichten, Kunden und Preise nicht. Jeder Besuch steht im <1>Änderungsprotokoll</1> Ihrer Firma."
          ),
          (words) => (
            <Link href="/dashboard/protokoll" className={linkClasses}>
              {words}
            </Link>
          )
        )}
      </p>
      {before.length > 0 && (
        <Card title={t("Bisher")}>
          <ul className="divide-y divide-gray-100 text-sm">
            {before.map((entry) => (
              <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                <span className="text-gray-900">
                  {t(
                    `${formatUntil(entry.from)} bis ${formatUntil(entry.until)}`
                  )}
                </span>
                <span className="block text-gray-600">
                  {t(SUPPORT_LEVELS[entry.level].label)}
                  {entry.grantedBy && t(`, gegeben von ${entry.grantedBy}`)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};

export default SupportSettings;

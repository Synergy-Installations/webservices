"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import {
  useGetLegalOverviewQuery,
  useRemoveLegalTextMutation,
} from "@com.synergy/frontend-backend-dashboard/api/legal";
import {
  LEGAL_KIND_KEYS,
  LEGAL_KINDS,
  type LegalKind,
  legalPath,
} from "@com.synergy/frontend-backend-dashboard/companies/legal";
import type { LegalOverview } from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { dayText } from "../../billing/texts";
import { ActionButton, ProblemText, Question } from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { SettingsLoading } from "../../settings/SettingsLoading";
import { Card } from "../../shared/page/Card";
import { buttonClasses, linkClasses } from "../../shared/page/classes";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { LegalTextForm } from "./LegalTextForm";
import { useT } from "../../shared/language/useT";

type Version = LegalOverview["versions"][number];

/** „Betreiber“ → „Rechtliches“: the texts and who said yes to them. */
export const OperatorLegal = () => {
  const t = useT();
  const query = useGetLegalOverviewQuery();
  const [writing, setWriting] = useState<LegalKind | null>(null);
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-sm text-gray-600">
        {t(
          "Eine Fassung ändert sich nach dem Veröffentlichen nicht mehr. Für eine Änderung veröffentlichen Sie eine neue. Bei AGB und Auftragsverarbeitung müssen die Firmen dann wieder zustimmen. Lassen Sie die Texte vorher prüfen, am besten von einer Anwältin oder einem Anwalt."
        )}
      </p>
      {LEGAL_KIND_KEYS.map((kind) => (
        <Kind
          key={kind}
          kind={kind}
          versions={data.versions.filter((entry) => entry.kind === kind)}
          isWriting={writing === kind}
          onWrite={() => setWriting(kind)}
          onClose={() => setWriting(null)}
        />
      ))}
    </div>
  );
};

const Kind = ({
  kind,
  versions,
  isWriting,
  onWrite,
  onClose,
}: {
  kind: LegalKind;
  versions: readonly Version[];
  isWriting: boolean;
  onWrite: () => void;
  onClose: () => void;
}) => {
  const t = useT();
  const [current, ...older] = versions;
  return (
    <Card
      title={t(LEGAL_KINDS[kind].title)}
      action={
        !isWriting && (
          <ActionButton variant="quiet" icon={Plus} onClick={onWrite}>
            {t("Neue Fassung")}
            <span className="sr-only">
              {" "}
              {t(`für ${LEGAL_KINDS[kind].name}`)}
            </span>
          </ActionButton>
        )
      }
    >
      {isWriting && (
        <LegalTextForm kind={kind} current={current} onClose={onClose} />
      )}
      {!isWriting &&
        (current ? (
          <Shown version={current} />
        ) : (
          <p className="text-sm text-gray-600">
            {t(
              `Noch nichts veröffentlicht.${LEGAL_KINDS[kind].mustAccept ? " Ohne das lassen sich Abos nicht einschalten." : ""}`
            )}
          </p>
        ))}
      {!isWriting && older.length > 0 && (
        <details className="mt-3 border-t border-gray-100 pt-2">
          <summary className="min-h-[44px] cursor-pointer py-2.5 text-sm font-medium text-gray-700">
            {t(`Ältere Fassungen (${older.length})`)}
          </summary>
          <ul className="divide-y divide-gray-100">
            {older.map((version) => (
              <li key={version.id} className="py-3">
                <Shown version={version} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
};

const Shown = ({ version }: { version: Version }) => {
  const t = useT();
  const [remove, { isLoading }] = useRemoveLegalTextMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { id, kind, label, validFrom, publishedAt, accepted, missing } =
    version;
  const { mustAccept } = LEGAL_KINDS[kind];

  const takeBack = async () => {
    const result = await remove(id);
    setIsAsking(false);
    if ("error" in result) {
      setProblem(
        settingsProblem(
          result.error,
          "Das hat nicht geklappt. Bitte gleich noch einmal versuchen."
        ).message
      );
    }
  };

  return (
    <div className="text-sm text-gray-900">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{label}</span>
        {version.isCurrent && (
          <StatusBadge tone="success">{t("Gilt jetzt")}</StatusBadge>
        )}
        <span className="text-gray-600">
          {t(
            `ab ${formatDay(validFrom)}, veröffentlicht am ${dayText(publishedAt)}`
          )}
        </span>
      </div>
      {mustAccept && (
        <div className="mt-2">
          {accepted.length > 0 && (
            <details>
              <summary className="cursor-pointer py-2 font-medium text-gray-700">
                {t(
                  `Zugestimmt: ${accepted.length} ${accepted.length === 1 ? "Firma" : "Firmen"}`
                )}
              </summary>
              <ul className="ml-5 list-disc space-y-1">
                {accepted.map((entry, index) => (
                  <li key={index} className="break-words">
                    {t(
                      `${entry.company}, am ${dayText(entry.at)}${entry.by ? ` von ${entry.by}` : ""}`
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {missing.length > 0 && (
            <p className="py-1 text-gray-600">
              {t(`Noch offen: ${missing.map((words) => t(words)).join(", ")}`)}
            </p>
          )}
        </div>
      )}
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <a
          href={`/at-AT${legalPath(kind, id)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses("secondary")}
        >
          {t("Ansehen")}
        </a>
        {version.pdf && (
          <a
            href={`/at-AT/api/legal/${id}`}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClasses}
          >
            {t("PDF öffnen")}
          </a>
        )}
        {!accepted.length && !isAsking && (
          <ActionButton variant="quiet" onClick={() => setIsAsking(true)}>
            {t("Zurückziehen")}
          </ActionButton>
        )}
      </div>
      {isAsking && (
        <div className="mt-2">
          <Question
            confirm={t("Zurückziehen")}
            variant="danger"
            isBusy={isLoading}
            onConfirm={takeBack}
            onCancel={() => setIsAsking(false)}
          >
            {t(
              "Diese Fassung ganz entfernen? Danach gilt wieder die vorige, wenn es eine gibt."
            )}
          </Question>
        </div>
      )}
    </div>
  );
};

export default OperatorLegal;

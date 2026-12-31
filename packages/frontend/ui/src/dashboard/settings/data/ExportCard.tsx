"use client";

import { useEffect, useState } from "react";
import {
  exportPartUrl,
  useAskForDataMutation,
  useGetDataExportsQuery,
  useWorkOnDataMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companyData";
import {
  type ExportView,
  sizeText,
} from "@com.synergy/frontend-backend-dashboard/companies/dataExport";
import { Download } from "lucide-react";
import { dayText } from "../../billing/texts";
import { ActionButton, Hint, ProblemText } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { buttonClasses } from "../../shared/page/classes";
import { SettingsLoading } from "../SettingsLoading";
import { settingsProblem } from "../settingsProblem";
import { useT } from "../../shared/language/useT";

/** Until the open page packs the next piece. */
const PAUSE_MS = 4_000;

/** „Alle Daten mitnehmen“: ask for them, and fetch the packages. */
export const ExportCard = () => {
  const t = useT();
  const query = useGetDataExportsQuery();
  const [ask, asking] = useAskForDataMutation();
  const data = query.data?.data;
  const [current, ...before] = data?.exports ?? [];
  useWorking(current?.state === "working");
  return (
    <Card title={t("Alle Daten mitnehmen")}>
      {!data ? (
        <SettingsLoading query={query} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="max-w-prose text-sm text-gray-700">
            <p>
              {t(
                "Sie bekommen alles, was Ihre Firma hier gespeichert hat: Projekte, Kontakte, Angebote, Rechnungen, Nachrichten, Fotos und alles andere. Als Tabellen für Excel und als Dateien für ein anderes Programm."
              )}
            </p>
            <p className="mt-2">
              {t(
                `Das Zusammenstellen dauert ein paar Minuten, bei vielen Fotos länger. Sie bekommen eine E-Mail, wenn alles bereit ist. Danach können Sie die Pakete ${data.days} Tage lang holen.`
              )}
            </p>
          </div>
          {current && <Package entry={current} />}
          {!data.whyNot && (
            <div>
              <ActionButton
                variant={current?.state === "ready" ? "secondary" : "primary"}
                isBusy={asking.isLoading}
                onClick={() => ask()}
              >
                {t(
                  current?.state === "ready"
                    ? "Daten neu zusammenstellen"
                    : "Daten zusammenstellen"
                )}
              </ActionButton>
            </div>
          )}
          {data.whyNot && current?.state !== "working" && (
            <p className="text-sm text-gray-600">{t(data.whyNot)}</p>
          )}
          {asking.isError && (
            <ProblemText>
              {t(
                settingsProblem(
                  asking.error,
                  "Das hat nicht geklappt. Bitte gleich noch einmal versuchen."
                ).message
              )}
            </ProblemText>
          )}
          {before.length > 0 && <Before entries={before} />}
        </div>
      )}
    </Card>
  );
};

/** The open page helps along, so that nobody has to wait for the night. */
function useWorking(isWorking: boolean) {
  const [work, { isLoading }] = useWorkOnDataMutation();
  // A new round after each answer, also after one that failed.
  useEffect(() => {
    if (!isWorking || isLoading) return;
    const timer = setTimeout(() => work(), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [isWorking, isLoading, work]);
}

const Package = ({ entry }: { entry: ExportView }) => {
  const t = useT();
  if (entry.state === "working") {
    return (
      <div role="status" className="rounded-lg bg-gray-50 p-3 text-sm">
        <p className="font-medium text-gray-900">
          {t(`Ihre Daten werden zusammengestellt: etwa ${entry.progress} %`)}
        </p>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200"
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full bg-cyan-700"
            style={{ width: `${Math.max(3, entry.progress)}%` }}
          />
        </div>
        <p className="mt-2 text-gray-600">
          {t(
            "Sie können die Seite schließen. Solange sie offen ist, geht es schneller."
          )}
        </p>
      </div>
    );
  }
  if (entry.state === "failed") {
    return (
      <Hint title={t("Das Zusammenstellen hat nicht geklappt")}>
        {t(
          "Bitte versuchen Sie es noch einmal. Klappt es wieder nicht, melden Sie sich bei uns."
        )}
      </Hint>
    );
  }
  if (entry.state === "expired") {
    return (
      <p className="text-sm text-gray-600">
        {t(
          `Die Pakete vom ${dayText(entry.askedAt)} sind gelöscht. Sie können Ihre Daten neu zusammenstellen lassen.`
        )}
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-gray-200 p-3 text-sm sm:p-4">
      <p className="font-medium text-gray-900">
        {t(`Ihre Daten vom ${dayText(entry.askedAt)} sind bereit`)}
      </p>
      <p className="mt-1 text-gray-600">
        {t(
          `Zu holen bis ${dayText(entry.expiresAt ?? "")}. Beginnen Sie mit „Daten 1“, darin steht eine Erklärung.`
        )}
      </p>
      <ul className="mt-3 divide-y divide-gray-100">
        {entry.parts.map((part) => (
          <li
            key={part.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <span className="min-w-0 break-words">
              <span className="text-gray-900">{t(part.name)}</span>
              <span className="block text-gray-600">
                {t(part.what)}, {sizeText(part.size)}
              </span>
            </span>
            <a
              href={exportPartUrl(entry.id, part.id)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses("secondary")}
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("Holen")}
              <span className="sr-only">: {t(part.name)}</span>
            </a>
          </li>
        ))}
      </ul>
      {entry.missing > 0 && (
        <p className="mt-3 text-gray-600">
          {t(
            entry.missing === 1
              ? "Eine Datei war nicht mehr gespeichert und fehlt."
              : `${entry.missing} Dateien waren nicht mehr gespeichert und fehlen.`
          )}
        </p>
      )}
    </div>
  );
};

const Before = ({ entries }: { entries: ExportView[] }) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="text-sm">
      <ActionButton variant="quiet" onClick={() => setIsOpen(!isOpen)}>
        {t(isOpen ? "Frühere ausblenden" : "Frühere anzeigen")}
      </ActionButton>
      {isOpen && (
        <ul className="ml-5 mt-2 list-disc text-gray-600">
          {entries.map((entry) => (
            <li key={entry.id}>
              {t(dayText(entry.askedAt))}
              {entry.askedBy && t(`, angefordert von ${entry.askedBy}`)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

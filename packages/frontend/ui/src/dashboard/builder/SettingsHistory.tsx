"use client";

import {
  type HistoryPage,
  useGetSettingsHistoryQuery,
  useRestoreSettingsMutation,
} from "@com.synergy/frontend-backend-dashboard/api/builder";
import { useState } from "react";
import { formatAuditDate } from "../audit/auditDisplay";
import { bookingProblem } from "../calendar/bookingTexts";
import { SettingsLoading } from "../settings/SettingsLoading";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { ChangeList, type NamedChangeView } from "./ChangeList";
import { SetupTransfer } from "./SetupTransfer";
import { useT } from "../shared/language/useT";

type Version = HistoryPage["versions"][number];

const FAILED = "Das hat nicht geklappt. Bitte gleich noch einmal versuchen.";

const VersionRow = ({
  version,
  who,
  onRestored,
}: {
  version: Version;
  who: string;
  onRestored: (text: string) => void;
}) => {
  const t = useT();
  const [restore, { isLoading }] = useRestoreSettingsMutation();
  const [ahead, setAhead] = useState<NamedChangeView[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (isTry: boolean) => {
    setProblem(null);
    const answer = await restore({ id: version._id, isTry });
    if ("error" in answer || !answer.data) {
      setProblem(bookingProblem(answer.error, FAILED));
      return;
    }
    if (isTry) {
      setAhead(answer.data.data.changes);
      return;
    }
    setAhead(null);
    onRestored(
      t(
        `${version.areaName}: Fassung vom ${formatAuditDate(version.at)} ist wiederhergestellt.`
      )
    );
  };
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <p className="flex flex-wrap items-center gap-2 font-medium text-gray-900">
            {t(version.areaName)}
            {version.isCurrent && (
              <StatusBadge tone="success">{t("Gilt jetzt")}</StatusBadge>
            )}
          </p>
          <p className="text-sm text-gray-600">
            {formatAuditDate(version.at)} · {who}
            {version.restoredFrom && t(" · wiederhergestellt")}
          </p>
        </div>
        {!version.isCurrent && !ahead && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void run(true)}
            className={buttonClasses("quiet")}
          >
            {t(isLoading ? "Wird verglichen …" : "Wiederherstellen")}
          </button>
        )}
      </div>
      {version.changes.length > 0 && !ahead && (
        <div className="mt-2">
          <ChangeList changes={version.changes} limit={6} />
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
      {ahead && (
        <div className="mt-3 rounded-lg bg-gray-50 p-3">
          {ahead.length ? (
            <>
              <p className="mb-2 text-sm font-medium text-gray-900">
                {t("Das ändert sich, wenn Sie diese Fassung zurückholen:")}
              </p>
              <ChangeList changes={ahead} />
            </>
          ) : (
            <p className="text-sm text-gray-700">
              {t("Es ist schon alles wie in dieser Fassung.")}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {ahead.length > 0 && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void run(false)}
                className={buttonClasses("primary")}
              >
                {t(
                  isLoading ? "Wird geholt …" : "Diese Fassung wiederherstellen"
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAhead(null)}
              className={buttonClasses("quiet")}
            >
              {t(ahead.length ? "Abbrechen" : "Schließen")}
            </button>
          </div>
        </div>
      )}
    </li>
  );
};

/** One page of the list; the next one is another of these below it. */
const Versions = ({
  area,
  before,
  onRestored,
}: {
  area: string;
  before: string | null;
  onRestored: (text: string) => void;
}) => {
  const t = useT();
  const query = useGetSettingsHistoryQuery(
    { area, before },
    { refetchOnMountOrArgChange: true }
  );
  const [isLonger, setIsLonger] = useState(false);
  const page = query.data?.data;
  if (!page) return <SettingsLoading query={query} />;
  const { versions, hasMore, people } = page;
  if (!versions.length) {
    return (
      <p className="text-sm text-gray-700">
        {t(
          "Noch nichts. Ab jetzt steht hier jede Änderung an den Einstellungen."
        )}
      </p>
    );
  }
  return (
    <>
      <ul className="space-y-3">
        {versions.map((version) => (
          <VersionRow
            key={version._id}
            version={version}
            who={
              version.isStart
                ? t("So war es davor")
                : version.by
                  ? (people[version.by] ?? t("Unbekannt"))
                  : t("Von selbst")
            }
            onRestored={onRestored}
          />
        ))}
      </ul>
      {hasMore && !isLonger && (
        <button
          type="button"
          onClick={() => setIsLonger(true)}
          className={buttonClasses("secondary", "mt-3")}
        >
          {t("Ältere anzeigen")}
        </button>
      )}
      {hasMore && isLonger && (
        <div className="mt-3">
          <Versions
            area={area}
            before={versions[versions.length - 1].at}
            onRestored={onRestored}
          />
        </div>
      )}
    </>
  );
};

/** „Verlauf“: earlier versions of the settings, and the setup as a file. */
export const SettingsHistory = () => {
  const t = useT();
  const [area, setArea] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const { data } = useGetSettingsHistoryQuery({ area: "", before: null });
  const areas = data?.data.areas ?? [];
  return (
    <div className="space-y-6">
      <div>
        {areas.length > 1 && (
          <label className="mb-4 block max-w-xs text-sm font-medium text-gray-900">
            <span className="mb-1 block">{t("Bereich")}</span>
            <select
              value={area}
              onChange={(event) => setArea(event.target.value)}
              className={`font-normal ${inputClasses}`}
            >
              <option value="">{t("Alle")}</option>
              {areas.map(({ key, name }) => (
                <option key={key} value={key}>
                  {t(name)}
                </option>
              ))}
            </select>
          </label>
        )}
        <p role="status" className="text-sm text-gray-700 empty:hidden">
          {t(message)}
        </p>
        <div className="mt-2">
          <Versions
            key={area}
            area={area}
            before={null}
            onRestored={setMessage}
          />
        </div>
      </div>
      <SetupTransfer />
    </div>
  );
};

export default SettingsHistory;

"use client";

import {
  handoverPdfUrl,
  handoverZipUrl,
  useDecideHandoverMutation,
  useGetHandoverQuery,
  useSaveHandoverMutation,
} from "@com.synergy/frontend-backend-dashboard/api/papers";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { FileText, FolderCheck, FolderDown } from "lucide-react";
import { useState } from "react";
import { answerText } from "../orders/answerText";
import { ConfirmRow } from "../orders/ConfirmRow";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { HandoverGroups } from "./HandoverGroups";
import { HandoverPicker } from "./HandoverPicker";
import { LoadState } from "./LoadState";
import { useT } from "../shared/language/useT";

const useHandover = (submitId: string) =>
  useGetHandoverQuery(submitId, { refetchOnMountOrArgChange: true });

const CoverLink = ({ submitId }: { submitId: string }) => {
  const t = useT();
  return (
    <a
      href={handoverPdfUrl(submitId)}
      target="_blank"
      rel="noreferrer"
      className={buttonClasses("secondary")}
    >
      <FileText className="h-4 w-4" aria-hidden="true" />
      {t("Deckblatt mit Inhalt (PDF)")}
    </a>
  );
};

/** One file with everything in it; for the customer the main thing here. */
const ZipLink = ({
  submitId,
  isMain = false,
}: {
  submitId: string;
  isMain?: boolean;
}) => {
  const t = useT();
  return (
    <a
      href={handoverZipUrl(submitId)}
      className={buttonClasses(isMain ? "primary" : "secondary")}
    >
      <FolderDown className="h-4 w-4" aria-hidden="true" />
      {t("Alles herunterladen (ZIP)")}
    </a>
  );
};

const dayOf = (at: string): string => formatDay(todayInVienna(new Date(at)));

/** For the customer: the released folder, nothing before that. */
export const CustomerHandover = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const { data, isLoading, error, refetch } = useHandover(submitId);
  if (!data || error) {
    return <LoadState isLoading={isLoading} onRetry={() => refetch()} />;
  }
  const { isShared, sharedAt, groups } = data.data;
  if (!isShared || !groups.length) {
    return (
      <EmptyState icon={FolderCheck} title={t("Ihre Unterlagen kommen noch")}>
        {t(
          "Wenn Ihre Anlage fertig ist, finden Sie hier Datenblätter, Pläne und Prüfbefund."
        )}
      </EmptyState>
    );
  }
  return (
    <Card title={t("Ihre Abschlussmappe")} icon={FolderCheck}>
      <p className="mb-3 text-sm text-gray-600">
        {t(
          `Alle Unterlagen zu Ihrer Anlage${sharedAt ? `, übergeben am ${dayOf(sharedAt)}` : ""}. Bitte gut aufheben.`
        )}
      </p>
      <HandoverGroups submitId={submitId} groups={groups} />
      <div className="mt-4 flex flex-wrap gap-2">
        <ZipLink submitId={submitId} isMain />
        <CoverLink submitId={submitId} />
      </div>
    </Card>
  );
};

/** For the office: put it together and hand it over. */
export const HandoverCard = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const { data, isLoading, error, refetch } = useHandover(submitId);
  const [save, saving] = useSaveHandoverMutation();
  const [decide, deciding] = useDecideHandoverMutation();
  const [mode, setMode] = useState<"pick" | "release" | "withdraw" | null>(
    null
  );
  const [problem, setProblem] = useState<string | null>(null);
  if (!data || error) {
    return <LoadState isLoading={isLoading} onRetry={() => refetch()} />;
  }
  const {
    isShared,
    sharedAt,
    groups,
    mayManage = false,
    mayRelease = false,
    revision = 0,
    hidden = 0,
    files = [],
  } = data.data;
  const count = groups.reduce((sum, group) => sum + group.files.length, 0);
  const run = async (
    action: Promise<{ data: unknown } | { error: unknown }>
  ) => {
    setProblem(null);
    const result = await action;
    if ("error" in result) setProblem(answerText(result.error));
    else setMode(null);
  };

  return (
    <Card title={t("Abschlussmappe für den Kunden")} icon={FolderCheck}>
      <div className="space-y-3">
        {isShared && sharedAt ? (
          <StatusBadge tone="success">
            {t(`Der Kunde sieht sie seit ${dayOf(sharedAt)}`)}
          </StatusBadge>
        ) : (
          <p className="text-sm text-gray-600">
            {t(
              "Datenblätter, Pläne, Prüfbefund, Fertigmeldung und Fotos an einem Ort. Der Kunde sieht sie erst, wenn Sie sie freigeben."
            )}
          </p>
        )}
        {mode === "pick" ? (
          <HandoverPicker
            submitId={submitId}
            files={files}
            chosen={groups.flatMap(({ key, files: own }) =>
              own.map(({ filePath }) => ({ group: key, filePath }))
            )}
            isSaving={saving.isLoading}
            onClose={() => setMode(null)}
            onSave={(items) => run(save({ submitId, revision, items }))}
          />
        ) : (
          (count > 0 || mayManage) && (
            <HandoverGroups
              submitId={submitId}
              groups={groups}
              showMissing={!isShared}
            />
          )
        )}
        {hidden > 0 && (
          <p className="text-sm text-amber-900">
            {t(
              hidden === 1
                ? "Eine weitere Datei dürfen Sie nicht sehen."
                : `${hidden} weitere Dateien dürfen Sie nicht sehen.`
            )}
          </p>
        )}
        {mode === "release" && (
          <ConfirmRow
            question={t(
              "Der Kunde sieht dann genau diese Dateien, auch wenn sie sonst nur für das Büro sind:"
            )}
            yes={t("Ja, für den Kunden freigeben")}
            isBusy={deciding.isLoading}
            onNo={() => setMode(null)}
            onYes={() => run(decide({ submitId, revision, action: "release" }))}
          >
            <ul className="mt-2 ml-5 list-disc text-sm text-gray-800">
              {groups.flatMap(({ files: own }) =>
                own.map(({ filePath, name }) => (
                  <li key={filePath} className="break-words">
                    {name}
                  </li>
                ))
              )}
            </ul>
          </ConfirmRow>
        )}
        {mode === "withdraw" && (
          <ConfirmRow
            question={t(
              "Der Kunde sieht die Mappe dann nicht mehr. Sie können sie ändern und neu freigeben."
            )}
            yes={t("Ja, zurücknehmen")}
            isBusy={deciding.isLoading}
            onNo={() => setMode(null)}
            onYes={() =>
              run(decide({ submitId, revision, action: "withdraw" }))
            }
          />
        )}
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {t(problem)}
          </p>
        )}
        {mode === null && (
          <div className="flex flex-wrap gap-2">
            {mayManage && !isShared && (
              <button
                type="button"
                onClick={() => {
                  setProblem(null);
                  setMode("pick");
                }}
                className={buttonClasses("secondary")}
              >
                {t(count ? "Dateien ändern" : "Dateien auswählen")}
              </button>
            )}
            {mayRelease && !isShared && count > 0 && (
              <button
                type="button"
                onClick={() => setMode("release")}
                className={buttonClasses("primary")}
              >
                {t("Für den Kunden freigeben")}
              </button>
            )}
            {count > 0 && <CoverLink submitId={submitId} />}
            {count > 0 && <ZipLink submitId={submitId} />}
            {mayRelease && isShared && (
              <button
                type="button"
                onClick={() => setMode("withdraw")}
                className={buttonClasses("quiet")}
              >
                {t("Freigabe zurücknehmen")}
              </button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};

export default HandoverCard;

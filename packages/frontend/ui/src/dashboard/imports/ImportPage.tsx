"use client";

import { ArrowLeft, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  importUrls,
  useDiscardImportMutation,
  useGetImportQuery,
  useGetImportsQuery,
  useTellImportMutation,
  useWorkOnImportMutation,
} from "@com.synergy/frontend-backend-dashboard/api/imports";
import {
  type ImportRunView,
  isBefore,
  isWorking,
  RUN_STATES,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { dayText } from "../billing/texts";
import { ActionButton, Hint, ProblemText, Question } from "../offers/fields";
import { problemOf } from "../offers/problem";
import { SettingsLoading } from "../settings/SettingsLoading";
import { useDownload } from "../shared/files/useDownload";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { PreviewCard } from "./PreviewCard";
import { ProgressBar } from "./ProgressBar";
import { ReadingCard } from "./ReadingCard";
import { TableCard } from "./TableCard";
import { countLines, FILE_NAMES, IMPORT_PAGE, percentOf, TONES } from "./texts";
import { UndoCard } from "./UndoCard";

/** Until the open page does the next piece. */
const PAUSE_MS = 1_500;

/** One import: look, change, take over, and back again. */
export const ImportPage = ({ id }: { id: string }) => {
  const t = useT();
  const query = useGetImportQuery(id, { refetchOnMountOrArgChange: true });
  const run = query.data?.data;
  useWorking(id, !!run && isWorking(run.state));
  const isGone = (query.error as { status?: unknown } | undefined)?.status;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link
          href={IMPORT_PAGE}
          className={`inline-flex items-center gap-1 text-sm ${linkClasses}`}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("Alle Importe")}
        </Link>
      </div>
      {isGone === 404 ? (
        <EmptyState title={t("Diesen Import gibt es nicht mehr.")} />
      ) : run ? (
        <Run run={run} />
      ) : (
        <SettingsLoading query={query} />
      )}
    </div>
  );
};

/** The open page helps along, so that nobody has to wait. */
function useWorking(id: string, isBusy: boolean) {
  const [work, { isLoading }] = useWorkOnImportMutation();
  // A new round after each answer, also after one that failed.
  useEffect(() => {
    if (!isBusy || isLoading) return;
    const timer = setTimeout(() => work(id), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [id, isBusy, isLoading, work]);
}

const Run = ({ run }: { run: ImportRunView }) => {
  const t = useT();
  const targets = useGetImportsQuery().data?.data.targets ?? [];
  const names = run.files.map(({ name }) => name).join(", ");
  const heading = useRef<HTMLHeadingElement>(null);
  const isBusy = isWorking(run.state);
  const wasBusy = useRef(isBusy);
  // The long list is gone with the click: to where it goes on.
  useEffect(() => {
    if (isBusy && !wasBusy.current) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView();
    }
    wasBusy.current = isBusy;
  }, [isBusy]);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-32 break-words text-lg font-semibold text-gray-900 focus:outline-none"
          >
            {names || t("Import")}
          </h2>
          <p className="text-sm text-gray-600">
            {t(dayText(run.createdAt))}
            {run.createdBy && ` · ${run.createdBy}`}
          </p>
        </div>
        <StatusBadge tone={TONES[run.state]}>
          {t(RUN_STATES[run.state])}
        </StatusBadge>
      </div>
      {run.problem && <Hint>{t(run.problem)}</Hint>}
      {run.state === "uploading" && (
        <Card title={t("Die Dateien sind noch nicht da")}>
          <p className="max-w-prose text-sm text-gray-700">
            {t(
              "Vielleicht wurde das Hochladen unterbrochen. Bitte verwerfen Sie diesen Import und wählen Sie die Dateien noch einmal."
            )}
          </p>
          <div className="mt-3">
            <Discard id={run._id} />
          </div>
        </Card>
      )}
      {isBusy && <Working run={run} />}
      {run.state === "draft" && (
        <>
          <Unread problems={run.problems} />
          {run.readings.length > 0 && (
            <ReadingCard run={run} targets={targets} />
          )}
          {run.tables.map((table) => (
            <TableCard
              key={table.id}
              run={run}
              table={table}
              allowed={targets}
            />
          ))}
          {run.tables.some(({ isOn }) => isOn) ? (
            <PreviewCard run={run} discard={<Discard id={run._id} />} />
          ) : (
            <div>
              <Discard id={run._id} />
            </div>
          )}
        </>
      )}
      {!isBefore(run.state) && !isBusy && <Result run={run} />}
    </>
  );
};

const WORKING: Partial<Record<ImportRunView["state"], string>> = {
  opening: "Die Dateien werden geöffnet.",
  reading: "Claude liest die Dateien. Das dauert ein paar Minuten.",
  applying: "Die Daten werden übernommen.",
  undoing: "Der Import wird zurückgenommen.",
};

const Working = ({ run }: { run: ImportRunView }) => {
  const t = useT();
  const { progress, state } = run;
  return (
    <Card title={t(RUN_STATES[state])} highlight>
      <div role="status" className="text-sm text-gray-900">
        <p className="mb-2">
          {t(WORKING[state] ?? "")}
          {!!progress?.total && state !== "reading" && (
            <span className="tabular-nums text-gray-600">
              {" "}
              {t(`${progress.done} von ${progress.total}`)}
            </span>
          )}
        </p>
        <ProgressBar percent={percentOf(run)} />
        <p className="mt-2 text-gray-600">
          {t(
            "Sie können die Seite schließen. Solange sie offen ist, geht es schneller."
          )}
        </p>
      </div>
    </Card>
  );
};

/** What could not be opened, and why. */
const Unread = ({ problems }: Pick<ImportRunView, "problems">) => {
  const t = useT();
  return problems.length ? (
    <Hint title={t("Das ließ sich nicht lesen")}>
      <ul className="space-y-1">
        {problems.map(({ name, reason }, index) => (
          <li key={index} className="break-words">
            <span className="font-medium">{name}</span>: {t(reason)}
          </li>
        ))}
      </ul>
    </Hint>
  ) : null;
};

const Discard = ({ id }: { id: string }) => {
  const t = useT();
  const router = useRouter();
  const [discard, { isLoading, error }] = useDiscardImportMutation();
  const [isAsking, setIsAsking] = useState(false);
  const run = async () => {
    const answer = await discard(id);
    if (!("error" in answer)) router.push(IMPORT_PAGE);
  };
  return isAsking ? (
    <Question
      confirm={t("Ja, verwerfen")}
      variant="danger"
      isBusy={isLoading}
      onConfirm={run}
      onCancel={() => setIsAsking(false)}
    >
      <p>
        {t(
          "Diesen Import verwerfen? Es wurde noch nichts übernommen. Die hochgeladenen Dateien werden gelöscht."
        )}
      </p>
      <ProblemText className="mt-2">
        {t(error ? problemOf(error).message : null)}
      </ProblemText>
    </Question>
  ) : (
    <ActionButton variant="quiet" onClick={() => setIsAsking(true)}>
      {t("Verwerfen")}
    </ActionButton>
  );
};

/** After it: the numbers, what did not work, and the way back. */
const Result = ({ run }: { run: ImportRunView }) => {
  const t = useT();
  const [tell, { isLoading, error }] = useTellImportMutation();
  const file = useDownload("Die Datei konnte nicht geladen werden.");
  const lines = countLines(t, run.counts);
  const wrong = (run.rows?.error ?? 0) + run.failed;
  return (
    <>
      <Card title={t(run.state === "undone" ? "Das war es" : "Ergebnis")}>
        {lines.length > 0 && (
          <dl className="divide-y divide-gray-100 text-sm">
            {lines.map(({ target, name, text }) => (
              <div key={target} className="flex justify-between gap-4 py-2">
                <dt className="min-w-0 break-words text-gray-900">{name}</dt>
                <dd className="shrink-0 text-gray-700">{text}</dd>
              </div>
            ))}
          </dl>
        )}
        {run.state === "undone" && (
          <p className="mt-2 text-sm text-gray-700">
            {t(
              run.kept
                ? `Zurückgenommen am ${dayText(run.undoneAt)}. Geblieben: ${run.kept}, weil daran schon gearbeitet wurde.`
                : `Zurückgenommen am ${dayText(run.undoneAt)}. Nichts davon ist geblieben.`
            )}
          </p>
        )}
        {run.state === "stopped" && (
          <div className="mt-3">
            <ActionButton
              variant="primary"
              isBusy={isLoading}
              onClick={() => tell({ id: run._id, step: { do: "resume" } })}
            >
              {t("Weitermachen")}
            </ActionButton>
            <ProblemText className="mt-2">
              {t(error ? problemOf(error).message : null)}
            </ProblemText>
          </div>
        )}
        {run.keptUntil && (
          <div className="mt-4 flex flex-wrap gap-2">
            {wrong > 0 && run.state !== "undone" && (
              <ActionButton
                icon={Download}
                disabled={file.isBusy}
                onClick={() =>
                  file.open(importUrls.problems(run._id), FILE_NAMES.problems)
                }
              >
                {t(
                  wrong === 1
                    ? "1 Zeile mit Fehler herunterladen"
                    : `${wrong} Zeilen mit Fehlern herunterladen`
                )}
              </ActionButton>
            )}
            {run.files.map(({ name }, index) => (
              <ActionButton
                key={index}
                variant="quiet"
                icon={Download}
                disabled={file.isBusy}
                onClick={() => file.open(importUrls.file(run._id, index), name)}
              >
                <span className="min-w-0 break-all">{name}</span>
              </ActionButton>
            ))}
          </div>
        )}
        <ProblemText className="mt-2">{t(file.problem)}</ProblemText>
        <p className="mt-3 text-sm text-gray-600">
          {t(
            run.keptUntil
              ? `Dateien und Zeilen bleiben bis ${dayText(run.keptUntil)}. Danach bleiben nur diese Zahlen.`
              : "Die Dateien und Zeilen dazu sind gelöscht. Zurücknehmen geht nicht mehr."
          )}
        </p>
      </Card>
      {run.keptUntil && ["done", "stopped"].includes(run.state) && (
        <UndoCard run={run} />
      )}
    </>
  );
};

export default ImportPage;

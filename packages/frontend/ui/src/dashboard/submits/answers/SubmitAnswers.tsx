"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Pencil,
} from "lucide-react";
import { useState } from "react";
import { Card } from "../../shared/page/Card";
import { buttonClasses, linkClasses } from "../../shared/page/classes";
import { DetailList } from "../../shared/page/DetailList";
import { EmptyState } from "../../shared/page/EmptyState";
import { SubmitPage } from "../detail/SubmitPage";
import { useSubmitPage } from "../detail/useSubmitPage";
import {
  CONFIGURATORS,
  configuratorPayloadsOf,
  submitSourceOf,
} from "@com.synergy/frontend-backend-dashboard/submitSources";
import { submitFileUrl } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { manualDetailRows, manualOriginText } from "../manualSubmitDisplay";
import { AnswersForm } from "./AnswersForm";
import { ConfiguratorCard } from "./configuratorViews";
import { AnswerFile, answerFiles, answerSections } from "./readAnswers";

const FileList = ({
  submitId,
  files,
}: {
  submitId: string;
  files: AnswerFile[];
}) => (
  <ul>
    {files.map((file, index) => (
      <li
        key={`${index}-${file.name}`}
        className="flex min-h-[44px] items-center break-all"
      >
        {file.filePath ? (
          <a
            href={submitFileUrl({
              submitId,
              kind: "answers",
              filePath: file.filePath,
            })}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex min-h-[44px] items-center gap-1.5 ${linkClasses}`}
          >
            {file.name}
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">(öffnet in einem neuen Fenster)</span>
          </a>
        ) : (
          file.name
        )}
      </li>
    ))}
  </ul>
);

/**
 * „Alle Angaben“: the answers of the questionnaire to read. Only
 * „Bearbeiten“ turns them into the form.
 */
export const SubmitAnswers = ({
  params: { id },
}: {
  params: { id: string };
}) => {
  const { submit, isProgressLoading, mayEdit } = useSubmitPage(id);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const sections = answerSections(submit?.data);
  const files = answerFiles(submit?.data);
  const manualRows = manualDetailRows(submit);
  // Sent from a configurator's own page: its result comes first. Added in
  // the Funnel: after the answers.
  const source = submitSourceOf(submit);
  const configurators = configuratorPayloadsOf(submit?.data).map((item) => {
    const { label, source: own } = CONFIGURATORS[item.kind];
    return {
      item,
      first: own === source,
      title: own === source ? `Geplant im ${label}` : `Mitgeschickt: ${label}`,
    };
  });
  const configuratorCards = (first: boolean) =>
    configurators
      .filter((entry) => entry.first === first)
      .map(({ item, title }) => (
        <ConfiguratorCard key={item.kind} item={item} title={title} />
      ));
  const isEmpty =
    !sections.length &&
    !files.length &&
    !manualRows?.length &&
    !configurators.length;

  const editButton = mayEdit && !isEditing && (
    <button
      type="button"
      onClick={() => {
        setIsSaved(false);
        setIsEditing(true);
      }}
      className={buttonClasses("secondary")}
    >
      <Pencil className="h-4 w-4" aria-hidden="true" />
      Bearbeiten
    </button>
  );

  return (
    <SubmitPage submitId={id}>
      <div className={isEditing ? "max-w-5xl" : "max-w-3xl"}>
        <Link
          href={`/dashboard/submits/${id}`}
          className={`inline-flex min-h-[44px] items-center text-sm ${linkClasses}`}
        >
          Zurück zur Übersicht
        </Link>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-gray-900">
            {isEditing ? "Angaben bearbeiten" : "Alle Angaben"}
          </h2>
          {!isProgressLoading && submit && !isEmpty && editButton}
        </div>

        {isSaved && !isEditing && (
          <p
            role="status"
            className="mb-4 flex items-center gap-2 rounded-lg bg-green-50 px-4 py-3 text-green-900"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            Gespeichert.
          </p>
        )}

        {isProgressLoading ? (
          <div role="status" className="animate-pulse space-y-4">
            <span className="sr-only">Angaben werden geladen…</span>
            <div className="h-40 rounded-xl bg-gray-200" />
            <div className="h-40 rounded-xl bg-gray-200" />
          </div>
        ) : !submit ? null : isEditing ? (
          <AnswersForm
            submitId={id}
            data={submit.data}
            onClose={() => setIsEditing(false)}
            onSaved={() => {
              setIsEditing(false);
              setIsSaved(true);
            }}
          />
        ) : isEmpty ? (
          <div className="rounded-xl border border-gray-200 bg-white">
            <EmptyState
              icon={ClipboardList}
              title="Noch keine Angaben"
              action={editButton}
            >
              Hier stehen die Antworten aus dem Fragebogen.
            </EmptyState>
          </div>
        ) : (
          <div className="space-y-4">
            {manualRows && manualRows.length > 0 && (
              <Card title="Aufgenommen vom Büro">
                <DetailList rows={manualRows} />
                <p className="mt-3 text-sm text-gray-600">
                  {manualOriginText(submit)}
                </p>
              </Card>
            )}
            {configuratorCards(true)}
            {sections.map((section) => (
              <Card key={section.key} title={section.title}>
                <DetailList rows={section.rows} />
              </Card>
            ))}
            {configuratorCards(false)}
            {files.length > 0 && (
              <Card title="Mitgeschickte Dateien">
                <FileList submitId={id} files={files} />
              </Card>
            )}
          </div>
        )}
      </div>
    </SubmitPage>
  );
};

export default SubmitAnswers;

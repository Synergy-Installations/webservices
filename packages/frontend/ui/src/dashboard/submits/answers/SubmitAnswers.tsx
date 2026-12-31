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
import { OwnFields, useOwnFields } from "../../builder/fields/OwnFields";
import { SubmitPage } from "../detail/SubmitPage";
import { useSubmitPage } from "../detail/useSubmitPage";
import {
  CONFIGURATORS,
  configuratorPayloadsOf,
  submitSourceOf,
} from "@com.synergy/frontend-backend-dashboard/submitSources";
import { submitFileUrl } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { manualDetailRows, manualOriginText } from "../manualSubmitDisplay";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { AnswersForm } from "./AnswersForm";
import { ManualEntryForm } from "./ManualEntryForm";
import { OwnAnswersForm } from "./OwnAnswersForm";
import { ConfiguratorCard } from "./configuratorViews";
import { AnswerFile, answerFiles, answerSections } from "./readAnswers";
import { useT } from "../../shared/language/useT";

const FileList = ({
  submitId,
  files,
}: {
  submitId: string;
  files: AnswerFile[];
}) => {
  const t = useT();
  return (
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
              <span className="sr-only">
                {t("(öffnet in einem neuen Fenster)")}
              </span>
            </a>
          ) : (
            file.name
          )}
        </li>
      ))}
    </ul>
  );
};

/**
 * „Alle Angaben“: the answers of the questionnaire to read. Only
 * „Bearbeiten“ turns them into the form.
 */
export const SubmitAnswers = ({
  params: { id },
}: {
  params: { id: string };
}) => {
  const t = useT();
  const { submit, isProgressLoading, mayEdit, isCustomer } = useSubmitPage(id);
  const access = useAccess();
  const ownPlace = { submitId: id, of: "project" } as const;
  const { groups: ownFields } = useOwnFields(ownPlace);
  const [isEditing, setIsEditing] = useState(false);
  const [isEditingManual, setIsEditingManual] = useState(false);
  /** „Gespeichert.“, or more. */
  const [saved, setSaved] = useState<string | null>(null);

  const sections = answerSections(submit?.data);
  const files = answerFiles(submit?.data);
  const manualRows = manualDetailRows(submit);
  const mayEditManual =
    !!manualRows && access.canEditManualEntry(submit, isCustomer);
  // Sent from a configurator's own page: its result comes first. Added in
  // the Funnel: after the answers.
  const source = submitSourceOf(submit);
  const configurators = configuratorPayloadsOf(submit?.data).map((item) => {
    const { label, source: own } = CONFIGURATORS[item.kind];
    return {
      item,
      first: own === source,
      title: t(
        own === source ? `Geplant im ${label}` : `Mitgeschickt: ${label}`
      ),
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
    !mayEditManual &&
    !configurators.length;

  const editing = {
    submitId: id,
    onClose: () => setIsEditing(false),
    onSaved: () => {
      setIsEditing(false);
      setSaved("Gespeichert.");
    },
  };

  const editButton = mayEdit && !isEditing && !isEditingManual && (
    <button
      type="button"
      onClick={() => {
        setSaved(null);
        setIsEditing(true);
      }}
      className={buttonClasses("secondary")}
    >
      <Pencil className="h-4 w-4" aria-hidden="true" />
      {t(manualRows ? "Fragebogen bearbeiten" : "Bearbeiten")}
    </button>
  );

  return (
    <SubmitPage submitId={id}>
      <div className={isEditing ? "max-w-5xl" : "max-w-3xl"}>
        <Link
          href={`/dashboard/submits/${id}`}
          className={`inline-flex min-h-[44px] items-center text-sm ${linkClasses}`}
        >
          {t("Zurück zur Übersicht")}
        </Link>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-gray-900">
            {t(isEditing ? "Angaben bearbeiten" : "Alle Angaben")}
          </h2>
          {!isProgressLoading && submit && !isEmpty && editButton}
        </div>

        {saved && !isEditing && !isEditingManual && (
          <p
            role="status"
            className="mb-4 flex items-center gap-2 rounded-lg bg-green-50 px-4 py-3 text-green-900"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t(saved)}
          </p>
        )}

        {isProgressLoading ? (
          <div role="status" className="animate-pulse space-y-4">
            <span className="sr-only">{t("Angaben werden geladen…")}</span>
            <div className="h-40 rounded-xl bg-gray-200" />
            <div className="h-40 rounded-xl bg-gray-200" />
          </div>
        ) : !submit ? null : isEditing ? (
          source === "questionnaire" ? (
            <OwnAnswersForm submit={submit} {...editing} />
          ) : (
            <AnswersForm data={submit.data} {...editing} />
          )
        ) : isEmpty && !ownFields.length ? (
          <div className="rounded-xl border border-gray-200 bg-white">
            <EmptyState
              icon={ClipboardList}
              title={t("Noch keine Angaben")}
              action={editButton}
            >
              {t("Hier stehen die Antworten aus dem Fragebogen.")}
            </EmptyState>
          </div>
        ) : (
          <div className="space-y-4">
            {manualRows && (manualRows.length > 0 || mayEditManual) && (
              <Card
                title={t("Aufgenommen vom Büro")}
                action={
                  mayEditManual &&
                  !isEditingManual && (
                    <button
                      type="button"
                      onClick={() => {
                        setSaved(null);
                        setIsEditingManual(true);
                      }}
                      className={buttonClasses("quiet", "!text-cyan-700")}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      {t("Bearbeiten")}
                    </button>
                  )
                }
              >
                {isEditingManual ? (
                  <ManualEntryForm
                    submitId={id}
                    submit={submit}
                    onClose={() => setIsEditingManual(false)}
                    onSaved={(note) => {
                      setIsEditingManual(false);
                      setSaved(
                        [t("Gespeichert."), note].filter(Boolean).join(" ")
                      );
                    }}
                  />
                ) : (
                  <DetailList
                    rows={manualRows.map((row) => ({
                      ...row,
                      label: t(row.label),
                    }))}
                  />
                )}
                <p className="mt-3 text-sm text-gray-600">
                  {manualOriginText(submit, t)}
                </p>
              </Card>
            )}
            <OwnFields place={ownPlace} />
            {configuratorCards(true)}
            {sections.map((section) => (
              <Card key={section.key} title={section.title}>
                <DetailList rows={section.rows} />
              </Card>
            ))}
            {configuratorCards(false)}
            {files.length > 0 && (
              <Card title={t("Mitgeschickte Dateien")}>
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

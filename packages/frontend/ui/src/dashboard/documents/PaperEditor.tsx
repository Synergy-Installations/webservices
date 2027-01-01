"use client";

import {
  paperPdfUrl,
  type PaperView,
  useDecidePaperMutation,
  useDeletePaperMutation,
  useDraftPaperMutation,
  useSavePaperMutation,
} from "@com.synergy/frontend-backend-dashboard/api/papers";
import { paperDefinition } from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { ArrowLeft, Check, FileText, Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import { answerText } from "../orders/answerText";
import { ConfirmRow } from "../orders/ConfirmRow";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { editOf, isChanged } from "./paperEdit";
import { PaperSectionFields } from "./PaperSectionFields";
import { useT } from "../shared/language/useT";

/** Writes the draft of a paper and releases it. */
export const PaperEditor = ({
  submitId,
  paper: opened,
  onClose,
}: {
  submitId: string;
  paper: PaperView;
  onClose: () => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  // The newest answer of the server; what is typed stands in `edit`.
  const [paper, setPaper] = useState(opened);
  const [edit, setEdit] = useState(() => editOf(opened));
  const [asks, setAsks] = useState<"release" | "delete" | "leave" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [savePaper, saving] = useSavePaperMutation();
  const [askClaude, drafting] = useDraftPaperMutation();
  const [decide, deciding] = useDecidePaperMutation();
  const [remove, removing] = useDeletePaperMutation();

  const { label, sections } = paperDefinition(paper.kind, paper.services);
  const ref = { submitId, paperId: paper._id };
  const hasChanges = isChanged(editOf(paper), edit);
  const isBusy =
    saving.isLoading ||
    drafting.isLoading ||
    deciding.isLoading ||
    removing.isLoading;

  /** Shows what the server stored, or why it did not. */
  const take = async (
    action: Promise<{ data: { data: PaperView } } | { error: unknown }>
  ): Promise<boolean> => {
    setProblem(null);
    const result = await action;
    if ("error" in result) {
      setProblem(answerText(result.error));
      return false;
    }
    setPaper(result.data.data);
    setEdit(editOf(result.data.data));
    return true;
  };
  const save = () =>
    take(
      savePaper({
        ...ref,
        revision: paper.revision,
        values: edit.values,
        photos: edit.photos.map(({ filePath, caption, section }) => ({
          filePath,
          caption,
          section,
        })),
        questions: edit.questions,
      }) as Parameters<typeof take>[0]
    );
  const finish = async (
    action: Promise<{ data: unknown } | { error: unknown }>
  ) => {
    setProblem(null);
    const result = await action;
    if ("error" in result) {
      setProblem(answerText(result.error));
      setAsks(null);
    } else onClose();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => (hasChanges ? setAsks("leave") : onClose())}
          className={buttonClasses("flush")}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("Alle Unterlagen")}
        </button>
        <h2 className="text-lg font-semibold text-gray-900">{t(label)}</h2>
        <StatusBadge tone="warning">
          {t(`Entwurf, Fassung ${paper.version}`)}
        </StatusBadge>
      </div>
      {asks === "leave" && (
        <ConfirmRow
          question={t("Es gibt Änderungen, die nicht gespeichert sind.")}
          yes={t("Speichern und schließen")}
          isBusy={saving.isLoading}
          onNo={() => setAsks(null)}
          onYes={async () => {
            if (await save()) onClose();
            else setAsks(null);
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className={buttonClasses("quiet", "mt-1 text-red-700")}
          >
            {t("Ohne Speichern schließen")}
          </button>
        </ConfirmRow>
      )}

      {isOn("workDocumentAiDraft") && (
        <Card title={t("Entwurf mit Claude")} icon={Sparkles}>
          <p className="text-sm text-gray-700">
            {t(
              "Claude schreibt die leeren Texte aus dem, was im Projekt steht, und fragt nach, was fehlt. Name und Adresse bekommt Claude nicht. Bitte alles prüfen."
            )}
          </p>
          <button
            type="button"
            disabled={isBusy}
            onClick={async () => {
              if (hasChanges && !(await save())) return;
              await take(askClaude(ref) as Parameters<typeof take>[0]);
            }}
            className={buttonClasses("secondary", "mt-3 max-sm:w-full")}
          >
            {drafting.isLoading && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {t(
              drafting.isLoading ? "Claude schreibt…" : "Texte schreiben lassen"
            )}
          </button>
        </Card>
      )}
      {edit.questions.length > 0 && (
        <Card title={t("Bitte noch klären")} highlight>
          <ul className="space-y-1">
            {edit.questions.map((question) => (
              <li
                key={question}
                className="flex items-center justify-between gap-3"
              >
                <span className="min-w-0 break-words text-gray-900">
                  {t(question)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEdit({
                      ...edit,
                      questions: edit.questions.filter(
                        (other) => other !== question
                      ),
                    })
                  }
                  className={buttonClasses("quiet", "shrink-0")}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t("Geklärt")}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-gray-600">
            {t("Das steht nicht auf der Unterlage.")}
          </p>
        </Card>
      )}

      {sections.map((section) => (
        <PaperSectionFields
          key={section.key}
          submitId={submitId}
          paperId={paper._id}
          section={section}
          values={edit.values}
          suggested={paper.suggested ?? {}}
          photos={edit.photos}
          files={paper.files ?? []}
          onValue={(key, value) =>
            setEdit((before) => ({
              ...before,
              values: { ...before.values, [key]: value },
            }))
          }
          onPhotos={(photos) => setEdit((before) => ({ ...before, photos }))}
        />
      ))}

      {asks === "release" && (
        <ConfirmRow
          question={t(
            "Das Montageteam sieht dann diese Fassung. Sie ändert sich nicht mehr; für Änderungen gibt es eine neue Fassung."
          )}
          yes={t("Ja, freigeben")}
          isBusy={deciding.isLoading}
          onNo={() => setAsks(null)}
          onYes={() =>
            finish(
              decide({ ...ref, revision: paper.revision, action: "release" })
            )
          }
        >
          {edit.questions.length > 0 && (
            <p className="mt-1 text-sm text-amber-900">
              {t(
                edit.questions.length === 1
                  ? "Eine Frage ist noch nicht geklärt."
                  : `${edit.questions.length} Fragen sind noch nicht geklärt.`
              )}
            </p>
          )}
        </ConfirmRow>
      )}
      {asks === "delete" && (
        <ConfirmRow
          question={t(
            "Diesen Entwurf löschen? Eine freigegebene Fassung bleibt."
          )}
          yes={t("Ja, löschen")}
          isDanger
          isBusy={removing.isLoading}
          onNo={() => setAsks(null)}
          onYes={() => finish(remove(ref))}
        />
      )}
      {problem && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {t(problem)}
        </p>
      )}
      {asks === null && (
        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-2 border-t border-gray-200 bg-gray-50 px-1 py-3">
          {hasChanges || !paper.mayRelease ? (
            <button
              type="button"
              disabled={isBusy || !hasChanges}
              onClick={save}
              className={buttonClasses("primary", "max-sm:w-full")}
            >
              {saving.isLoading && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {t(hasChanges ? "Speichern" : "Gespeichert")}
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setAsks("release")}
              className={buttonClasses("primary", "max-sm:w-full")}
            >
              {t("Freigeben")}
            </button>
          )}
          {!hasChanges && (
            <a
              href={paperPdfUrl(ref)}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses("secondary")}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              {t("PDF ansehen")}
            </a>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setAsks("delete")}
            className={buttonClasses("quiet", "text-red-700")}
          >
            {t("Entwurf löschen")}
          </button>
        </div>
      )}
    </div>
  );
};

export default PaperEditor;

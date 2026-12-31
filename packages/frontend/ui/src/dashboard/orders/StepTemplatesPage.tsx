"use client";

import {
  useCopyStepTemplateMutation,
  useGetStepTemplatesQuery,
  useMakeStandardTemplateMutation,
  useResetStepTemplateMutation,
} from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import type { TemplateView } from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { useState } from "react";
import { FeatureGate } from "../platform/FeatureGate";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { StatusBadge } from "../shared/page/StatusBadge";
import { answerText } from "./answerText";
import { ConfirmRow } from "./ConfirmRow";
import { TemplateEditor } from "./TemplateEditor";
import { useT } from "../shared/language/useT";

/** What the question asks: back to the start, or gone. */
type Question = { key: string; kind: "reset" | "standard" };

const TemplateCard = ({
  template,
  onEdit,
  onCopy,
  isBusy,
  question,
  onAsk,
  onConfirm,
}: {
  template: TemplateView;
  onEdit: () => void;
  onCopy: () => void;
  isBusy: boolean;
  question: Question | null;
  onAsk: (question: Question | null) => void;
  onConfirm: () => void;
}) => {
  const t = useT();
  const isOwn = template.origin === "own";
  const count = template.steps.length;
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 break-words text-base font-semibold text-gray-900">
          {template.name}
        </h2>
        {template.isStandard && (
          <StatusBadge tone="info">{t("Für neue Anfragen")}</StatusBadge>
        )}
        {template.origin === "changed" && (
          <StatusBadge>{t("Geändert")}</StatusBadge>
        )}
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {[
          t(count === 1 ? "1 Schritt" : `${count} Schritte`),
          template.description,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {question ? (
        <div className="mt-3">
          <ConfirmRow
            isBusy={isBusy}
            isDanger={question.kind === "reset"}
            onNo={() => onAsk(null)}
            onYes={onConfirm}
            {...(question.kind === "standard"
              ? {
                  question: t(
                    `Neue Anfragen bekommen dann „${template.name}“. Bestehende bleiben, wie sie sind.`
                  ),
                  yes: t("Ja, verwenden"),
                }
              : isOwn
                ? {
                    question: t(
                      `„${template.name}“ löschen? Schritte in bestehenden Anfragen bleiben.`
                    ),
                    yes: t("Ja, löschen"),
                  }
                : {
                    question: t(
                      "Alle Ihre Änderungen an dieser Vorlage gehen verloren. Schritte in bestehenden Anfragen bleiben."
                    ),
                    yes: t("Ja, zurücksetzen"),
                  })}
          />
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onEdit}
            className={buttonClasses("secondary")}
          >
            {t("Ändern")}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCopy}
            className={buttonClasses("quiet")}
          >
            {t("Kopie anlegen")}
          </button>
          {!template.isStandard && (
            <button
              type="button"
              onClick={() => onAsk({ key: template.key, kind: "standard" })}
              className={buttonClasses("quiet")}
            >
              {t("Für neue Anfragen verwenden")}
            </button>
          )}
          {template.origin !== "code" && (
            <button
              type="button"
              onClick={() => onAsk({ key: template.key, kind: "reset" })}
              className={buttonClasses("quiet", "text-red-700")}
            >
              {t(isOwn ? "Löschen" : "Auf Standard zurücksetzen")}
            </button>
          )}
        </div>
      )}
    </li>
  );
};

const Templates = () => {
  const t = useT();
  const { data, isLoading, error, refetch } = useGetStepTemplatesQuery(
    undefined,
    { refetchOnMountOrArgChange: true }
  );
  const [copy, copying] = useCopyStepTemplateMutation();
  const [makeStandard, making] = useMakeStandardTemplateMutation();
  const [reset, resetting] = useResetStepTemplateMutation();
  // The Vorlage as it was opened: loading the list again changes nothing.
  const [edited, setEdited] = useState<TemplateView | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isBusy = copying.isLoading || making.isLoading || resetting.isLoading;

  if (edited) {
    return (
      <TemplateEditor
        key={edited.key}
        template={edited}
        onClose={() => setEdited(null)}
      />
    );
  }
  if (isLoading) {
    return (
      <p role="status" className="text-sm text-gray-600">
        {t("Wird geladen…")}
      </p>
    );
  }
  if (!data || error) {
    return (
      <EmptyState
        title={t("Die Vorlagen konnten nicht geladen werden.")}
        action={
          <button
            type="button"
            onClick={() => refetch()}
            className={buttonClasses("secondary")}
          >
            {t("Noch einmal versuchen")}
          </button>
        }
      />
    );
  }

  return (
    <>
      {problem && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
      <ul className="space-y-3">
        {data.data.templates.map((template) => (
          <TemplateCard
            key={template.key}
            template={template}
            isBusy={isBusy}
            onEdit={() => setEdited(template)}
            onCopy={async () => {
              setProblem(null);
              const result = await copy({ copyOf: template.key });
              if ("error" in result) {
                setProblem(answerText(result.error));
                return;
              }
              const { key, templates } = result.data.data;
              setEdited(templates.find((entry) => entry.key === key) ?? null);
            }}
            question={question?.key === template.key ? question : null}
            onAsk={setQuestion}
            onConfirm={async () => {
              setProblem(null);
              const result = await (question?.kind === "standard"
                ? makeStandard({ key: template.key })
                : reset({ key: template.key }));
              if ("error" in result) setProblem(answerText(result.error));
              setQuestion(null);
            }}
          />
        ))}
      </ul>
    </>
  );
};

/** /dashboard/vorlagen: the steps new Anfragen get. For admins. */
export const StepTemplatesPage = () => {
  const t = useT();
  return (
    <PageShell
      title={t("Vorlagen für Schritte")}
      intro={t(
        "Änderungen gelten für neue Anfragen und für „Mit Vorlage vergleichen“. Schritte in bestehenden Anfragen ändern sich nicht."
      )}
    >
      <FeatureGate
        feature="stepTemplateEditor"
        allowed={({ isAdmin }) => isAdmin}
      >
        <Templates />
      </FeatureGate>
    </PageShell>
  );
};

export default StepTemplatesPage;

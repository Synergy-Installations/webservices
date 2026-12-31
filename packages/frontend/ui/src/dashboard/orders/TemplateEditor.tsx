"use client";

import { useSaveStepTemplateMutation } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import {
  TEMPLATE_LIMITS,
  type TemplateView,
} from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { ChevronLeft, Plus } from "lucide-react";
import { useState } from "react";
import { SaveRow } from "../settings/SaveRow";
import { Card } from "../shared/page/Card";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { answerText } from "./answerText";
import { ConfirmRow } from "./ConfirmRow";
import {
  contentOfDraft,
  draftOf,
  type DraftStep,
  emptyStep,
  isSameContent,
  movedEntry,
} from "./templateDraft";
import { TemplateStepEditor } from "./TemplateStepEditor";
import { useT } from "../shared/language/useT";

/**
 * Changes one Vorlage. Nothing is saved before „Speichern“; if somebody else
 * saved meanwhile, the server says so and the entries stay here.
 */
export const TemplateEditor = ({
  template,
  onClose,
}: {
  template: TemplateView;
  onClose: () => void;
}) => {
  const t = useT();
  const [saveTemplate, { isLoading }] = useSaveStepTemplateMutation();
  const [saved, setSaved] = useState(() => draftOf(template));
  // The version these entries belong to, not the newest one of the list.
  const [version, setVersion] = useState(template.version);
  const [draft, setDraft] = useState(saved);
  const [openId, setOpenId] = useState<number | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const isDirty = !isSameContent(draft, saved);
  const setSteps = (steps: DraftStep[]) => {
    setIsSaved(false);
    setDraft((before) => ({ ...before, steps }));
  };

  const save = async () => {
    setProblem(null);
    const result = await saveTemplate({
      key: template.key,
      version,
      ...contentOfDraft(draft),
    });
    if ("error" in result) {
      setProblem(
        answerText(
          result.error,
          "Nicht gespeichert. Ihre Eingaben stehen noch da, bitte gleich noch einmal versuchen."
        )
      );
      return;
    }
    const next = result.data.data.templates.find(
      (entry) => entry.key === template.key
    );
    if (next) {
      const stored = draftOf(next);
      setVersion(next.version);
      setSaved(stored);
      setDraft(stored);
      setOpenId(null);
    }
    setIsSaved(true);
  };

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => (isDirty ? setIsLeaving(true) : onClose())}
        className={buttonClasses("flush", "text-cyan-700")}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        {t("Alle Vorlagen")}
      </button>
      {isLeaving && (
        <ConfirmRow
          question={t(
            "Ihre Änderungen sind noch nicht gespeichert. Trotzdem zurück?"
          )}
          yes={t("Ja, Änderungen verwerfen")}
          isDanger
          onYes={onClose}
          onNo={() => setIsLeaving(false)}
        />
      )}

      <Card title={t("Vorlage")}>
        <div className="space-y-3">
          <label className="block text-sm font-medium text-gray-900">
            <span className="mb-1 block">{t("Name")}</span>
            <input
              type="text"
              value={draft.name}
              maxLength={TEMPLATE_LIMITS.name}
              onChange={(event) => {
                setIsSaved(false);
                setDraft({ ...draft, name: event.target.value });
              }}
              className={inputClasses}
            />
          </label>
          <label className="block text-sm font-medium text-gray-900">
            <span className="mb-1 block">{t("Wofür ist sie?")}</span>
            <input
              type="text"
              value={draft.description}
              maxLength={TEMPLATE_LIMITS.description}
              onChange={(event) => {
                setIsSaved(false);
                setDraft({ ...draft, description: event.target.value });
              }}
              className={inputClasses}
            />
          </label>
        </div>
      </Card>

      <section aria-labelledby="template-steps">
        <h2
          id="template-steps"
          className="mb-2 text-base font-semibold text-gray-900"
        >
          {t("Schritte")}
        </h2>
        <ol className="space-y-2">
          {draft.steps.map((step, index) => (
            <TemplateStepEditor
              key={step.id}
              step={step}
              number={index + 1}
              isFirst={index === 0}
              isLast={index === draft.steps.length - 1}
              isOpen={openId === step.id}
              onToggle={() => setOpenId(openId === step.id ? null : step.id)}
              onChange={(change) =>
                setSteps(
                  draft.steps.map((other) =>
                    other.id === step.id ? { ...other, ...change } : other
                  )
                )
              }
              onMove={(direction) =>
                setSteps(movedEntry(draft.steps, step.id, direction))
              }
              onDelete={() =>
                setSteps(draft.steps.filter((other) => other.id !== step.id))
              }
            />
          ))}
        </ol>
        {draft.steps.length < TEMPLATE_LIMITS.steps && (
          <button
            type="button"
            onClick={() => {
              const step = emptyStep();
              setSteps([...draft.steps, step]);
              setOpenId(step.id);
            }}
            className={buttonClasses("secondary", "mt-3")}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("Schritt hinzufügen")}
          </button>
        )}
      </section>

      <div className="sticky bottom-0 -mx-4 bg-gray-50/95 px-4 pb-3 sm:mx-0 sm:px-0">
        <SaveRow
          isDirty={isDirty}
          isSaving={isLoading}
          isSaved={isSaved}
          problem={t(problem)}
          onSave={save}
          onDiscard={() => {
            setDraft(saved);
            setProblem(null);
          }}
        />
      </div>
    </div>
  );
};

export default TemplateEditor;

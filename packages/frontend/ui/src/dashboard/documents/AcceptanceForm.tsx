"use client";

import {
  type AcceptanceRow,
  useSaveAcceptanceMutation,
} from "@com.synergy/frontend-backend-dashboard/api/signatures";
import {
  ACCEPTANCE_LIMITS,
  ACCEPTANCE_RESULTS,
  type AcceptanceInput,
  type AcceptanceResult,
  checksByService,
  type Defect,
  signingProblems,
} from "@com.synergy/frontend-backend-dashboard/documents/acceptance";
import { dayAfter } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { PenLine, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  ActionButton,
  CheckField,
  ProblemText,
  TextField,
} from "../offers/fields";
import { type Problem, problemOf } from "../offers/problem";
import { PhotoStrip } from "../orders/PhotoStrip";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const newId = () =>
  Math.random().toString(36).slice(2, 12).padEnd(6, "0").toLowerCase();

/** An Abnahmeprotokoll while it can still be changed. */
export const AcceptanceForm = ({
  submitId,
  draft,
  start,
  defectDays,
  onSaved,
  onSign,
  onClose,
}: {
  submitId: string;
  /** Without: a new one. */
  draft?: AcceptanceRow;
  start: AcceptanceInput;
  /** Suggested time to mend something. */
  defectDays: number;
  onSaved: (acceptanceId: string) => void;
  /** Saved and complete: on to the signatures. */
  onSign: (acceptanceId: string) => void;
  onClose: () => void;
}) => {
  const t = useT();
  const [input, setInput] = useState<AcceptanceInput>(() => ({
    ...(draft ?? start),
  }));
  const [save, saving] = useSaveAcceptanceMutation();
  const [problem, setProblem] = useState<Problem | null>(null);
  const set = (change: Partial<AcceptanceInput>) =>
    setInput((before) => ({ ...before, ...change }));
  const setDefect = (id: string, change: (defect: Defect) => Defect) =>
    setInput((before) => ({
      ...before,
      defects: before.defects.map((defect) =>
        defect.id === id ? change(defect) : defect
      ),
    }));
  const errors = problem?.fields ?? {};

  const store = async (): Promise<string | null> => {
    setProblem(null);
    const result = await save({
      submitId,
      acceptanceId: draft?._id,
      input: {
        day: input.day,
        place: input.place,
        people: input.people,
        scope: input.scope,
        result: input.result,
        remarks: input.remarks,
        defects: input.defects,
        ...(input.checks ? { checks: input.checks } : {}),
        ...(draft ? { revision: draft.revision } : {}),
      },
    });
    if ("error" in result) {
      setProblem(problemOf(result.error));
      return null;
    }
    return result.data.data.acceptanceId ?? null;
  };
  const goOn = async () => {
    const missing = signingProblems({
      ...input,
      scope: input.scope.trim(),
      remarks: input.remarks.trim(),
    });
    if (Object.keys(missing).length) {
      setProblem({
        message: t("Bitte die markierten Felder prüfen."),
        fields: missing,
      });
      return;
    }
    const id = await store();
    if (id) onSign(id);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("Tag")}
          type="date"
          value={input.day}
          error={t(errors.day)}
          onChange={(day) => set({ day })}
        />
        <TextField
          label={t("Montageort")}
          value={input.place}
          maxLength={ACCEPTANCE_LIMITS.place}
          error={t(errors.place)}
          onChange={(place) => set({ place })}
        />
      </div>
      <TextField
        label={t("Wer ist dabei?")}
        placeholder={t("z. B. Kunde, Montageleiter")}
        value={input.people}
        maxLength={ACCEPTANCE_LIMITS.people}
        error={t(errors.people)}
        onChange={(people) => set({ people })}
      />
      <TextField
        label={t("Was wird übernommen?")}
        rows={3}
        value={input.scope}
        maxLength={ACCEPTANCE_LIMITS.scope}
        error={t(errors.scope)}
        onChange={(scope) => set({ scope })}
      />
      {checksByService(input.checks).map(({ service, checks }) => (
        <fieldset key={service}>
          <legend className="text-sm text-gray-900">
            {t(`${service}: gemeinsam angesehen`)}
          </legend>
          {checks.map((check) => (
            <CheckField
              key={check.id}
              label={t(check.text)}
              checked={check.done}
              onChange={(done) =>
                set({
                  checks: input.checks?.map((entry) =>
                    entry.id === check.id ? { ...entry, done } : entry
                  ),
                })
              }
            />
          ))}
        </fieldset>
      ))}
      <fieldset>
        <legend className="mb-1 text-sm text-gray-900">{t("Ergebnis")}</legend>
        {(Object.keys(ACCEPTANCE_RESULTS) as AcceptanceResult[]).map((key) => (
          <label
            key={key}
            className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-900"
          >
            <input
              type="radio"
              name="acceptance-result"
              checked={input.result === key}
              onChange={() => set({ result: key })}
              className={`h-5 w-5 border-gray-400 accent-cyan-700 ${focusRing}`}
            />
            {t(ACCEPTANCE_RESULTS[key])}
          </label>
        ))}
        <ProblemText>{t(errors.result)}</ProblemText>
      </fieldset>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-900">
          {t("Vorbehalte und Mängel")}
        </h3>
        {input.defects.map((defect, index) => (
          <div
            key={defect.id}
            className="space-y-3 rounded-lg bg-gray-50 p-3 sm:p-4"
          >
            <TextField
              label={t(`${index + 1}. Was passt nicht?`)}
              rows={2}
              autoFocus={!defect.text}
              value={defect.text}
              maxLength={ACCEPTANCE_LIMITS.defect}
              error={t(errors[`defects.${defect.id}`])}
              onChange={(text) =>
                setDefect(defect.id, (before) => ({ ...before, text }))
              }
            />
            <TextField
              label={t("Zu beheben bis")}
              type="date"
              value={defect.dueDate ?? ""}
              onChange={(day) =>
                setDefect(defect.id, (before) => ({
                  ...before,
                  dueDate: day || null,
                }))
              }
            />
            <PhotoStrip
              submitId={submitId}
              purpose="defect"
              photos={defect.photos}
              urlOf={(filePath) =>
                orderFileUrl({
                  submitId,
                  kind: "acceptance",
                  itemId: draft?._id,
                  filePath,
                })
              }
              onAdd={
                defect.photos.length < ACCEPTANCE_LIMITS.photos
                  ? async (photo) => {
                      setDefect(defect.id, (before) => ({
                        ...before,
                        photos: [...before.photos, photo],
                      }));
                      return true;
                    }
                  : undefined
              }
              onRemove={(filePath) =>
                setDefect(defect.id, (before) => ({
                  ...before,
                  photos: before.photos.filter(
                    (photo) => photo.filePath !== filePath
                  ),
                }))
              }
            />
            <ActionButton
              variant="quiet"
              icon={Trash2}
              onClick={() =>
                set({
                  defects: input.defects.filter(({ id }) => id !== defect.id),
                })
              }
            >
              {t("Entfernen")}
            </ActionButton>
          </div>
        ))}
        <ProblemText>{t(errors.defects)}</ProblemText>
        {input.defects.length < ACCEPTANCE_LIMITS.defects && (
          <ActionButton
            icon={Plus}
            onClick={() =>
              set({
                defects: [
                  ...input.defects,
                  {
                    id: newId(),
                    text: "",
                    dueDate: dayAfter(todayInVienna(), defectDays),
                    photos: [],
                  },
                ],
              })
            }
          >
            {t("Mangel eintragen")}
          </ActionButton>
        )}
      </section>
      <TextField
        label={t("Anmerkungen")}
        rows={3}
        value={input.remarks}
        maxLength={ACCEPTANCE_LIMITS.remarks}
        error={t(errors.remarks)}
        onChange={(remarks) => set({ remarks })}
      />
      <ProblemText>{t(problem?.message)}</ProblemText>
      <div className="flex flex-col gap-2 sm:flex-row">
        <ActionButton
          variant="primary"
          icon={PenLine}
          isBusy={saving.isLoading}
          onClick={goOn}
        >
          {t("Weiter zum Unterschreiben")}
        </ActionButton>
        <ActionButton
          disabled={saving.isLoading}
          onClick={async () => {
            const id = await store();
            if (id) onSaved(id);
          }}
        >
          {t("Als Entwurf speichern")}
        </ActionButton>
        <ActionButton
          variant="quiet"
          disabled={saving.isLoading}
          onClick={onClose}
        >
          {t("Abbrechen")}
        </ActionButton>
      </div>
    </div>
  );
};

export default AcceptanceForm;

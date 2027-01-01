"use client";

import { ArrowLeft, Check } from "lucide-react";
import { useMemo, useState } from "react";
import { useSaveOfferMutation } from "@com.synergy/frontend-backend-dashboard/api/offer";
import { useGetCalculationValuesQuery } from "@com.synergy/frontend-backend-dashboard/api/prices";
import {
  CUSTOMER_TYPES,
  CustomerType,
} from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  OFFER_VARIANTS,
  OfferVariant,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import {
  marginOf,
  OfferLine,
  offerTotals,
  workNet,
} from "@com.synergy/frontend-backend-dashboard/offers/lines";
import {
  Offer,
  OFFER_KINDS,
  OFFER_LIMITS,
  OFFER_TEXT_KEYS,
  OFFER_TEXTS,
  OfferKind,
  offerName,
  parseOfferContent,
  releaseProblems,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { checkPrice } from "@com.synergy/frontend-backend-dashboard/offers/priceCheck";
import type { Tax } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Card } from "../shared/page/Card";
import {
  contentBodyOf,
  ContentDraft,
  contentDraftOf,
  numberText,
  readLine,
} from "./calculationDraft";
import { MarginText, PriceCheckText, TotalsList } from "./CalculationResult";
import {
  ActionButton,
  Choice,
  Hint,
  ProblemText,
  Question,
  SelectField,
  TextField,
} from "./fields";
import { LineEditor } from "./LineEditor";
import { FIELDS_WRONG, Problem, problemOf } from "./problem";
import { TaxFields } from "./TaxFields";
import { useT } from "../shared/language/useT";

/** Sums of what is typed; null while an amount is too large to add up. */
function sumsOf(lines: OfferLine[], tax: Tax) {
  try {
    return {
      totals: offerTotals(lines, tax),
      margin: marginOf(lines),
      workCents: workNet(lines),
    };
  } catch {
    return null;
  }
}

/** A draft to work on: lines, texts and the facts at the top. */
export const OfferEditor = ({
  submitId,
  offer,
  onClose,
  onCalculate,
  onPreview,
}: {
  submitId: string;
  offer: Offer;
  onClose: () => void;
  /** Both get the offer as it is saved. */
  onCalculate: (offer: Offer) => void;
  onPreview: (offer: Offer) => void;
}) => {
  const t = useT();
  const [stored, setStored] = useState(offer);
  const [draft, setDraft] = useState<ContentDraft>(() =>
    contentDraftOf(offer.content)
  );
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [save, { isLoading }] = useSaveOfferMutation();
  const values = useGetCalculationValuesQuery().data?.data;
  const { tolerancePercent } = useFeatures().configOf("offers");
  const errors = problem?.fields ?? {};
  const isDirty =
    JSON.stringify(draft) !== JSON.stringify(contentDraftOf(stored.content));

  const lines = useMemo(() => draft.lines.map(readLine), [draft.lines]);
  const sums = sumsOf(lines, draft.tax);
  const problems = releaseProblems({
    ...draft,
    tolerancePercent: null,
    openQuestions: [],
    lines,
  });

  const set = (change: Partial<ContentDraft>) => {
    setDraft((before) => ({ ...before, ...change }));
    setIsSaved(false);
  };

  /** Saves if there is something to save; null if that failed. */
  const store = async (): Promise<Offer | null> => {
    if (!isDirty) return stored;
    const content = contentBodyOf(draft);
    const parsed = parseOfferContent(content);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return null;
    }
    setProblem(null);
    const result = await save({
      submitId,
      offerId: stored._id,
      revision: stored.revision,
      content,
    });
    if ("error" in result) {
      setProblem(problemOf(result.error));
      return null;
    }
    const saved = result.data!.data;
    setStored(saved);
    setDraft(contentDraftOf(saved.content));
    setIsSaved(true);
    return saved;
  };
  const storeThen = async (next: (offer: Offer) => void) => {
    const saved = await store();
    if (saved) next(saved);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ActionButton
          variant="flush"
          icon={ArrowLeft}
          onClick={() => (isDirty ? setIsLeaving(true) : onClose())}
        >
          {t("Alle Angebote")}
        </ActionButton>
        <p className="text-sm text-gray-600">{t(offerName(stored))}</p>
      </div>
      {isLeaving && (
        <Question
          confirm={t("Speichern und zurück")}
          isBusy={isLoading}
          onConfirm={async () => {
            if (await store()) onClose();
            else setIsLeaving(false);
          }}
          onCancel={() => setIsLeaving(false)}
        >
          {t("Sie haben etwas geändert und noch nicht gespeichert.")}{" "}
          <button
            type="button"
            onClick={onClose}
            className="font-medium text-red-700 underline underline-offset-2"
          >
            {t("Änderungen verwerfen")}
          </button>
        </Question>
      )}

      <Card
        title={t("Positionen")}
        action={
          <ActionButton
            variant="quiet"
            disabled={isLoading}
            onClick={() => storeThen(onCalculate)}
          >
            {t(draft.calculation ? "Kalkulation ändern" : "Kalkulieren")}
          </ActionButton>
        }
      >
        <LineEditor
          lines={draft.lines}
          services={draft.services ?? []}
          customerType={draft.customerType}
          errors={errors}
          onChange={(next) => set({ lines: next })}
        />
        {sums && lines.length > 0 && (
          <div className="mt-5 flex flex-col gap-4 border-t border-gray-200 pt-4">
            <TotalsList totals={sums.totals} tax={draft.tax} />
            <div className="flex flex-col gap-3 rounded-lg bg-gray-50 p-3">
              <p className="text-sm font-semibold text-gray-600">
                {t("Nur für das Büro")}
              </p>
              <MarginText margin={sums.margin} />
              {draft.calculation &&
                values &&
                draft.variant !== "materialOnly" && (
                  <PriceCheckText
                    result={checkPrice(
                      draft.calculation,
                      values,
                      sums.workCents,
                      draft.calculation.kwp
                    )}
                  />
                )}
            </div>
          </div>
        )}
        {!sums && (
          <ProblemText className="mt-3">
            {t("Ein Betrag ist zu groß.")}
          </ProblemText>
        )}
      </Card>

      <Card title={t("Angaben")}>
        <div className="mb-4">
          <Choice
            label={t("Art des Angebots")}
            options={t.all(OFFER_KINDS)}
            value={draft.kind}
            onChange={(kind: OfferKind) =>
              set({
                kind,
                tolerancePercent:
                  draft.tolerancePercent || numberText(tolerancePercent),
              })
            }
          />
          <p className="mt-2 text-sm text-gray-600">
            {t(
              draft.kind === "estimate"
                ? "Ein Richtwert ist unverbindlich und lässt sich nicht online annehmen."
                : "Ein Detailangebot ist verbindlich, sobald es der Kunde annimmt."
            )}
          </p>
        </div>
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <TextField
            label={t("Titel")}
            className="sm:col-span-2"
            value={draft.title}
            maxLength={OFFER_LIMITS.title}
            error={t(errors.title)}
            onChange={(title) => set({ title })}
          />
          <TextField
            label={t("Name und Adresse des Kunden")}
            rows={4}
            className="sm:row-span-3"
            value={draft.recipient}
            maxLength={OFFER_LIMITS.recipient}
            error={t(errors.recipient)}
            onChange={(recipient) => set({ recipient })}
          />
          <TextField
            label={t("Gültig bis")}
            type="date"
            value={draft.validUntil}
            error={t(errors.validUntil)}
            onChange={(validUntil) => set({ validUntil })}
          />
          {draft.kind === "estimate" && (
            <TextField
              label={t("Spielraum")}
              numeric
              unit="± %"
              value={draft.tolerancePercent}
              error={t(errors.tolerancePercent)}
              onChange={(value) => set({ tolerancePercent: value })}
            />
          )}
          <SelectField
            label={t("Kunde")}
            options={t.all(CUSTOMER_TYPES)}
            value={draft.customerType}
            onChange={(value) => set({ customerType: value as CustomerType })}
          />
          <SelectField
            label={t("Angeboten wird")}
            options={t.all(OFFER_VARIANTS)}
            value={draft.variant}
            error={t(errors.variant)}
            onChange={(value) => set({ variant: value as OfferVariant })}
          />
          <TaxFields
            tax={draft.tax}
            error={t(errors.tax)}
            onChange={(tax) => set({ tax })}
          />
        </div>
      </Card>

      <Card title={t("Texte")}>
        {draft.textsFromClaude && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-cyan-50 p-3 text-sm text-cyan-950">
            <span>
              {t("Die Texte hat Claude vorgeschlagen. Bitte durchlesen.")}
            </span>
            <ActionButton
              icon={Check}
              onClick={() => set({ textsFromClaude: false })}
            >
              {t("Texte geprüft")}
            </ActionButton>
          </div>
        )}
        <div className="flex flex-col gap-3">
          {OFFER_TEXT_KEYS.map((key) => (
            <TextField
              key={key}
              label={t(OFFER_TEXTS[key].label)}
              rows={key === "service" ? 6 : 3}
              help={t(
                key === "payment" && !draft.texts.payment
                  ? "Wird beim nächsten Angebot übernommen."
                  : undefined
              )}
              value={draft.texts[key]}
              maxLength={OFFER_TEXTS[key].maxLength}
              error={t(errors[`texts.${key}`])}
              onChange={(text) =>
                set({ texts: { ...draft.texts, [key]: text } })
              }
            />
          ))}
        </div>
      </Card>

      <Card title={t("Nur für das Büro")}>
        <div className="flex flex-col gap-3">
          <TextField
            label={t("Offene Fragen an den Kunden")}
            help={t("Je Zeile eine Frage. Steht nicht auf dem Angebot.")}
            rows={4}
            value={draft.openQuestions}
            error={t(errors.openQuestions)}
            onChange={(openQuestions) => set({ openQuestions })}
          />
          <TextField
            label={t("Interne Notiz")}
            rows={3}
            value={draft.internalNote}
            maxLength={OFFER_LIMITS.internalNote}
            error={t(errors.internalNote)}
            onChange={(internalNote) => set({ internalNote })}
          />
        </div>
      </Card>

      {problems.length > 0 && (
        <Hint title={t("Vor der Freigabe noch zu tun")}>
          <ul className="ml-5 list-disc">
            {problems.map((text) => (
              <li key={text}>{t(text)}</li>
            ))}
          </ul>
        </Hint>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-gray-200 bg-white px-4 py-3 sm:mx-0 sm:rounded-xl sm:border">
        <ProblemText className="mb-2">{t(problem?.message)}</ProblemText>
        <div className="flex flex-wrap items-center gap-2">
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            onClick={() => storeThen(onPreview)}
          >
            {t("Ansehen und freigeben")}
          </ActionButton>
          {isDirty && (
            <ActionButton disabled={isLoading} onClick={() => void store()}>
              {t("Speichern")}
            </ActionButton>
          )}
          <span role="status" className="text-sm font-medium text-green-800">
            {isSaved && !isDirty && t("Gespeichert")}
          </span>
        </div>
      </div>
    </div>
  );
};

export default OfferEditor;

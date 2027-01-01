"use client";

import { Calculator, FilePlus2, ReceiptText, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  OfficeOffers as Offers,
  useCreateOfferMutation,
  useRunOfferActionMutation,
} from "@com.synergy/frontend-backend-dashboard/api/offer";
import {
  useGetArticlesQuery,
  useGetCalculationValuesQuery,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { calculate } from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import { changedByHand } from "@com.synergy/frontend-backend-dashboard/offers/createContent";
import { lineName } from "@com.synergy/frontend-backend-dashboard/offers/lines";
import type { Offer } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { MaterialRequests } from "./MaterialRequests";
import { EmptyState } from "../shared/page/EmptyState";
import { CalculationForm } from "./CalculationForm";
import { ClaudeDraft } from "./ClaudeDraft";
import { ActionButton, Hint, MoreMenu, ProblemText } from "./fields";
import { OfferCard } from "./OfferCard";
import { OfferEditor } from "./OfferEditor";
import { Problem, problemOf } from "./problem";
import { ReleasePreview } from "./ReleasePreview";
import { offerSeries } from "./offerSeries";
import { useT } from "../shared/language/useT";

type View =
  | { kind: "list" }
  | { kind: "calculate" }
  | { kind: "claude" }
  /** With the offer as the last step left it: the list may not be there yet. */
  | { kind: "edit" | "recalculate" | "release"; offer: Offer };

/** Tab „Angebot“ for the office. */
export const OfficeOffers = ({
  submitId,
  data,
}: {
  submitId: string;
  data: Offers;
}) => {
  const t = useT();
  const { canManageOffers } = useAccess();
  const { isOn } = useFeatures();
  const [view, setView] = useState<View>({ kind: "list" });
  const [message, setMessage] = useState<{
    offerId: string;
    text: string | null;
  } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [create, creating] = useCreateOfferMutation();
  const [run, running] = useRunOfferActionMutation();

  const show = (next: View) => {
    setProblem(null);
    setView(next);
  };
  // The next part starts at its top, not where the last one was scrolled to.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) {
      top.current?.scrollIntoView();
    }
  }, [view]);
  const list = () => show({ kind: "list" });
  const series = offerSeries(data.offers);
  const listed =
    "offer" in view
      ? data.offers.find(({ _id }) => _id === view.offer._id)
      : undefined;
  const offer =
    "offer" in view && (listed?.revision ?? -1) < view.offer.revision
      ? view.offer
      : listed;

  const start = async (
    body: { from: "empty" } | { from: "calculation"; calculation: unknown }
  ) => {
    setProblem(null);
    const result = await create({ submitId, ...body });
    if ("error" in result) setProblem(problemOf(result.error));
    else show({ kind: "edit", offer: result.data!.data });
  };

  const content = () => {
    if (view.kind === "calculate") {
      return (
        <CalculationForm
          start={data.start.calculation}
          project={data.start.calculation}
          submitLabel={t("Angebot anlegen")}
          isBusy={creating.isLoading}
          problem={problem}
          onSubmit={(calculation) =>
            start({ from: "calculation", calculation })
          }
          onCancel={list}
        />
      );
    }
    if (view.kind === "claude") {
      return (
        <ClaudeDraft
          submitId={submitId}
          onDone={(next) => show({ kind: "edit", offer: next })}
          onCancel={list}
        />
      );
    }
    if (offer && view.kind === "edit") {
      return (
        <OfferEditor
          key={offer._id}
          submitId={submitId}
          offer={offer}
          onClose={list}
          onCalculate={(saved) => show({ kind: "recalculate", offer: saved })}
          onPreview={(saved) => show({ kind: "release", offer: saved })}
        />
      );
    }
    if (offer && view.kind === "recalculate") {
      return (
        <>
          <ChangedLines offer={offer} />
          <CalculationForm
            key={offer._id}
            start={offer.content.calculation ?? data.start.calculation}
            project={data.start.calculation}
            submitLabel={t("Ins Angebot übernehmen")}
            isBusy={running.isLoading}
            problem={problem}
            onSubmit={async (calculation) => {
              setProblem(null);
              const result = await run({
                submitId,
                offerId: offer._id,
                action: "recalculate",
                revision: offer.revision,
                calculation,
              });
              if ("error" in result) setProblem(problemOf(result.error));
              else show({ kind: "edit", offer: result.data!.data.offer });
            }}
            onCancel={() => show({ kind: "edit", offer })}
          />
        </>
      );
    }
    if (offer && view.kind === "release") {
      return (
        <ReleasePreview
          submitId={submitId}
          offer={offer}
          data={data}
          onBack={() =>
            show(canManageOffers ? { kind: "edit", offer } : { kind: "list" })
          }
          onDone={(text) => {
            setMessage({ offerId: offer._id, text });
            list();
          }}
        />
      );
    }
    return (
      <div className="flex max-w-3xl flex-col gap-4">
        {!series.length && (
          <EmptyState
            icon={ReceiptText}
            title={t("Noch kein Angebot")}
            action={
              canManageOffers && (
                <div className="flex flex-wrap justify-center gap-2">
                  <ActionButton
                    variant="primary"
                    icon={Calculator}
                    onClick={() => show({ kind: "calculate" })}
                  >
                    {t("Angebot kalkulieren")}
                  </ActionButton>
                  <OtherWays
                    withClaude={isOn("offerAiDraft")}
                    isBusy={creating.isLoading}
                    onClaude={() => show({ kind: "claude" })}
                    onEmpty={() => void start({ from: "empty" })}
                  />
                </div>
              )
            }
          >
            {t(
              "Größe, Dachart und Komponenten sind aus der Anfrage schon eingetragen, soweit sie bekannt sind."
            )}
          </EmptyState>
        )}
        {series.map(({ newest, older }) => (
          <OfferCard
            // A new version is a new card: open questions of the old one go.
            key={`${newest._id}-${message?.offerId === newest._id ? "sent" : ""}`}
            submitId={submitId}
            offer={newest}
            older={older}
            customerEmail={data.customerEmail}
            message={t(message?.offerId === newest._id ? message.text : null)}
            onOpen={(next) => show({ kind: "edit", offer: next })}
            onPreview={(next) => show({ kind: "release", offer: next })}
          />
        ))}
        {series.length > 0 && canManageOffers && (
          <div className="flex flex-wrap gap-2">
            <ActionButton
              icon={Calculator}
              onClick={() => show({ kind: "calculate" })}
            >
              {t("Weiteres Angebot kalkulieren")}
            </ActionButton>
            <OtherWays
              withClaude={isOn("offerAiDraft")}
              isBusy={creating.isLoading}
              onClaude={() => show({ kind: "claude" })}
              onEmpty={() => void start({ from: "empty" })}
            />
          </div>
        )}
        <ProblemText>{t(problem?.message)}</ProblemText>
        {isOn("materialRequests") && (
          <MaterialRequests
            submitId={submitId}
            offer={
              series.find(({ newest }) => newest.answer?.accepted)?.newest ??
              series[0]?.newest ??
              null
            }
          />
        )}
      </div>
    );
  };

  return (
    <div ref={top} className="scroll-mt-32">
      {content()}
    </div>
  );
};

/** With Claude or from nothing: rarer than the calculation. */
const OtherWays = ({
  withClaude,
  isBusy,
  onClaude,
  onEmpty,
}: {
  withClaude: boolean;
  isBusy: boolean;
  onClaude: () => void;
  onEmpty: () => void;
}) => {
  const t = useT();
  return (
    <>
      {withClaude && (
        <ActionButton icon={Sparkles} disabled={isBusy} onClick={onClaude}>
          {t("Mit Claude vorbereiten")}
        </ActionButton>
      )}
      <MoreMenu
        about={t("neuen Angeboten")}
        disabled={isBusy}
        actions={[
          {
            label: t("Leeres Angebot anlegen"),
            icon: FilePlus2,
            onClick: onEmpty,
          },
        ]}
      />
    </>
  );
};

/** Before calculating again: which changes by hand would be lost. */
const ChangedLines = ({ offer }: { offer: Offer }) => {
  const t = useT();
  const values = useGetCalculationValuesQuery().data?.data;
  const articles = useGetArticlesQuery().data?.data;
  const { calculation, lines } = offer.content;
  const changed = useMemo(
    () =>
      calculation && values && articles
        ? changedByHand(
            lines,
            calculate(calculation, { values, articles, today: todayInVienna() })
              .lines
          )
        : [],
    [calculation, lines, values, articles]
  );
  if (!changed.length) return null;
  return (
    <div className="mb-4">
      <Hint title={t("Diese Zeilen sind anders als die Kalkulation")}>
        {t(
          `${changed.map(lineName).join(", ")}. Beim Übernehmen werden sie neu gerechnet. Eigene Zeilen bleiben.`
        )}
      </Hint>
    </div>
  );
};

export default OfficeOffers;

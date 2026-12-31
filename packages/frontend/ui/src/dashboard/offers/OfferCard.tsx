"use client";

import {
  Ban,
  Copy,
  Download,
  FilePlus2,
  Pause,
  Play,
  Send,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  OfferAction,
  useCreateOfferMutation,
  useDeleteOfferMutation,
  useRunOfferActionMutation,
} from "@com.synergy/frontend-backend-dashboard/api/offer";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { offerTotals } from "@com.synergy/frontend-backend-dashboard/offers/lines";
import {
  ATTENTION,
  Offer,
  OFFER_KINDS,
  OFFER_STATUS,
  offerAttention,
  offerName,
  offerStatus,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { offerFilename } from "@com.synergy/frontend-backend-dashboard/offers/offerPdf";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Card } from "../shared/page/Card";
import { StatusBadge } from "../shared/page/StatusBadge";
import { AnswerForm } from "./AnswerForm";
import { AcceptedNext } from "./AcceptedNext";
import {
  ActionButton,
  MenuAction,
  MoreMenu,
  ProblemText,
  Question,
} from "./fields";
import { dayOf, OFFER_TONES, releaseWords } from "./offerDisplay";
import { OpenQuestions } from "./OpenQuestions";
import { problemOf } from "./problem";
import { useOfferPdf } from "./useOfferPdf";
import { useT } from "../shared/language/useT";

type Asking = "delete" | "withdraw" | "markSent" | "clearAnswer" | null;

/** One offer for the office: where it stands and what comes next. */
export const OfferCard = ({
  submitId,
  offer,
  older,
  customerEmail,
  message,
  onOpen,
  onPreview,
}: {
  submitId: string;
  /** The newest version. */
  offer: Offer;
  older: readonly Offer[];
  customerEmail: string | null;
  /** What was left to do after the last step. */
  message: string | null;
  /** Opens a draft in the editor. */
  onOpen: (offer: Offer) => void;
  onPreview: (offer: Offer) => void;
}) => {
  const t = useT();
  const { canManageOffers, canRelease } = useAccess();
  const { priceMaxAgeDays } = useFeatures().configOf("dealers");
  const [run, running] = useRunOfferActionMutation();
  const [create, creating] = useCreateOfferMutation();
  const [remove, removing] = useDeleteOfferMutation();
  const pdf = useOfferPdf(submitId);
  const [asking, setAsking] = useState<Asking>(null);
  const [answering, setAnswering] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(message);
  const isBusy = running.isLoading || creating.isLoading || removing.isLoading;

  const { content, release, answer } = offer;
  const status = offerStatus(offer);
  const isOut = ["released", "sent", "expired"].includes(status);
  const total = offerTotals(content.lines, content.tax);
  const key = { submitId, offerId: offer._id };

  const act = async (action: OfferAction): Promise<Offer | null> => {
    setProblem(null);
    const result = await run({ ...key, ...action });
    setAsking(null);
    if ("error" in result) {
      setProblem(problemOf(result.error).message);
      return null;
    }
    setProblem(result.data!.data.problem);
    return result.data!.data.offer;
  };
  const simple = (
    action: Exclude<OfferAction["action"], "release" | "recalculate">
  ) => act({ action });
  const newVersion = async () => {
    const next = await simple("newVersion");
    if (next) onOpen(next);
  };
  const copy = async () => {
    setProblem(null);
    const result = await create({ submitId, from: "copy", offerId: offer._id });
    if ("error" in result) setProblem(problemOf(result.error).message);
    else onOpen(result.data!.data);
  };
  const savePdf = () =>
    pdf.open(
      offer._id,
      offerFilename({ number: offer.number, version: release.version })
    );

  const actions: (MenuAction | false)[] = [
    status !== "draft" && {
      label: t("PDF speichern"),
      icon: Download,
      onClick: () => void savePdf(),
    },
    canRelease &&
      status === "released" && {
        label: t("Als gesendet eintragen"),
        icon: Send,
        onClick: () => setAsking("markSent"),
      },
    canManageOffers &&
      isOut && {
        label: t("Absage eintragen"),
        icon: X,
        onClick: () => setAnswering(false),
      },
    canManageOffers &&
      isOut &&
      status !== "expired" && {
        label: t("Neue Fassung schreiben"),
        icon: FilePlus2,
        onClick: () => void newVersion(),
      },
    canManageOffers && {
      label: t("Kopie als neues Angebot"),
      icon: Copy,
      onClick: () => void copy(),
    },
    canManageOffers &&
      (isOut || status === "draft") && {
        label: t("Auf Eis legen"),
        icon: Pause,
        onClick: () => void simple("hold"),
      },
    canManageOffers &&
      !!answer && {
        label: t(answer.accepted ? "Zusage entfernen" : "Absage entfernen"),
        icon: Undo2,
        isDanger: true,
        onClick: () => setAsking("clearAnswer"),
      },
    canRelease &&
      ["released", "sent"].includes(release.state) &&
      !answer?.accepted && {
        label: t("Zurückziehen"),
        icon: Ban,
        isDanger: true,
        onClick: () => setAsking("withdraw"),
      },
    canManageOffers &&
      release.state === "draft" && {
        label: t("Entwurf löschen"),
        icon: Trash2,
        isDanger: true,
        onClick: () => setAsking("delete"),
      },
  ];

  const attention = offerAttention(offer, { maxAgeDays: priceMaxAgeDays });
  const facts = [
    t(OFFER_KINDS[content.kind]),
    t((status !== "draft" && releaseWords(release)) || null),
    status !== "accepted" &&
      status !== "withdrawn" &&
      t(`gültig bis ${formatDay(content.validUntil)}`),
  ].filter(Boolean);

  return (
    <Card
      title={t(offerName(offer))}
      highlight={!["declined", "withdrawn"].includes(status)}
      action={
        <MoreMenu
          about={t(offerName(offer))}
          actions={actions}
          disabled={isBusy}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <p className="break-words text-gray-900">{content.title}</p>
          <p className="mt-0.5 text-lg font-semibold text-gray-900">
            {formatCents(total.grossCents)}
            <span className="text-sm font-normal text-gray-600">
              {t(content.tax.rate ? " mit USt" : " ohne USt")}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-gray-600">
            <StatusBadge tone={OFFER_TONES[status]}>
              {t(OFFER_STATUS[status])}
            </StatusBadge>
            <span>{facts.join(" · ")}</span>
          </div>
          {attention.length > 0 && (
            <p className="mt-2 text-sm text-amber-900">
              {attention.map((entry) => t(ATTENTION[entry])).join(" · ")}
            </p>
          )}
          {answer && (
            <p className="mt-2 whitespace-pre-line break-words text-sm text-gray-900">
              {t(
                `${answer.accepted ? "Zusage" : "Absage"} von ${answer.name} am ${dayOf(answer.at)}${answer.online ? " im Dashboard" : ", vom Büro eingetragen"}${answer.reason ? `: ${answer.reason}` : ""}`
              )}
            </p>
          )}
        </div>

        <ProblemText>{t(problem ?? pdf.problem)}</ProblemText>

        {asking && (
          <OfferQuestion
            asking={asking}
            offer={offer}
            isBusy={isBusy}
            onCancel={() => setAsking(null)}
            onConfirm={async () => {
              if (asking !== "delete") {
                await simple(asking);
                return;
              }
              setProblem(null);
              const result = await remove(key);
              if ("error" in result) {
                setProblem(problemOf(result.error).message);
                setAsking(null);
              }
            }}
          />
        )}

        {answering !== null ? (
          <AnswerForm
            key={String(answering)}
            submitId={submitId}
            offerId={offer._id}
            version={release.version}
            accepted={answering}
            online={false}
            startName={content.recipient.split("\n")[0] ?? ""}
            total={formatCents(total.grossCents)}
            onClose={() => setAnswering(null)}
          />
        ) : (
          !asking && (
            <div className="flex flex-wrap gap-2">
              {status === "draft" && canManageOffers && (
                <ActionButton variant="primary" onClick={() => onOpen(offer)}>
                  {t("Weiter bearbeiten")}
                </ActionButton>
              )}
              {status === "draft" && (
                <ActionButton onClick={() => onPreview(offer)}>
                  {t(canRelease ? "Ansehen und freigeben" : "Ansehen")}
                </ActionButton>
              )}
              {status === "released" && canRelease && customerEmail && (
                <ActionButton
                  variant="primary"
                  icon={Send}
                  isBusy={running.isLoading}
                  onClick={() => void simple("send")}
                >
                  {t("An den Kunden senden")}
                </ActionButton>
              )}
              {status === "released" && !customerEmail && (
                <ActionButton
                  variant="primary"
                  icon={Download}
                  isBusy={pdf.isBusy}
                  onClick={() => void savePdf()}
                >
                  {t("PDF speichern")}
                </ActionButton>
              )}
              {isOut && canManageOffers && (
                <ActionButton
                  variant={status === "sent" ? "primary" : "secondary"}
                  onClick={() => setAnswering(true)}
                >
                  {t("Zusage eintragen")}
                </ActionButton>
              )}
              {status === "expired" && canManageOffers && (
                <ActionButton
                  variant="primary"
                  icon={FilePlus2}
                  isBusy={running.isLoading}
                  onClick={() => void newVersion()}
                >
                  {t("Neue Fassung schreiben")}
                </ActionButton>
              )}
              {["declined", "withdrawn"].includes(status) &&
                canManageOffers && (
                  <ActionButton
                    icon={FilePlus2}
                    isBusy={running.isLoading}
                    onClick={() => void newVersion()}
                  >
                    {t("Neue Fassung schreiben")}
                  </ActionButton>
                )}
              {status === "onHold" && canManageOffers && (
                <ActionButton
                  variant="primary"
                  icon={Play}
                  isBusy={running.isLoading}
                  onClick={() => void simple("resume")}
                >
                  {t("Wieder aufnehmen")}
                </ActionButton>
              )}
            </div>
          )
        )}

        {status === "accepted" && <AcceptedNext submitId={submitId} />}
        {content.openQuestions.length > 0 && !answer && (
          <OpenQuestions
            submitId={submitId}
            questions={content.openQuestions}
          />
        )}
        {older.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer py-2 font-medium text-cyan-700">
              {t(`Frühere Fassungen (${older.length})`)}
            </summary>
            <ul className="divide-y divide-gray-100">
              {older.map((entry) => (
                <li
                  key={entry._id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-gray-900"
                >
                  <span>
                    {t(
                      `Fassung ${entry.release.version}: ${formatCents(
                        offerTotals(entry.content.lines, entry.content.tax)
                          .grossCents
                      )}`
                    )}
                    <span className="text-gray-600">
                      {" "}
                      {t(OFFER_STATUS[offerStatus(entry)])}
                    </span>
                  </span>
                  <ActionButton
                    variant="quiet"
                    icon={Download}
                    disabled={pdf.isBusy}
                    onClick={() =>
                      pdf.open(
                        entry._id,
                        offerFilename({
                          number: entry.number,
                          version: entry.release.version,
                        })
                      )
                    }
                  >
                    {t("PDF")}
                  </ActionButton>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Card>
  );
};

const OfferQuestion = ({
  asking,
  offer,
  isBusy,
  onConfirm,
  onCancel,
}: {
  asking: Exclude<Asking, null>;
  offer: Offer;
  isBusy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const texts: Record<
    Exclude<Asking, null>,
    { text: string; confirm: string; isDanger: boolean }
  > = {
    delete: {
      text: t("Den Entwurf löschen? Das lässt sich nicht rückgängig machen."),
      confirm: t("Entwurf löschen"),
      isDanger: true,
    },
    withdraw: {
      text: t(
        `${offerName(offer)} zurückziehen? Der Kunde sieht es dann nicht mehr und kann es nicht mehr annehmen. Eine E-Mail bekommt er nicht.`
      ),
      confirm: t("Zurückziehen"),
      isDanger: true,
    },
    markSent: {
      text: t(
        "Haben Sie dem Kunden das Angebot schon selbst geschickt oder gegeben?"
      ),
      confirm: t("Ja, als gesendet eintragen"),
      isDanger: false,
    },
    clearAnswer: {
      text: t(
        "Die Antwort des Kunden wieder entfernen? Das Angebot ist dann wieder offen."
      ),
      confirm: t("Antwort entfernen"),
      isDanger: true,
    },
  };
  const { text, confirm, isDanger } = texts[asking];
  return (
    <Question
      confirm={t(confirm)}
      variant={isDanger ? "danger" : "primary"}
      isBusy={isBusy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {t(text)}
    </Question>
  );
};

export default OfferCard;

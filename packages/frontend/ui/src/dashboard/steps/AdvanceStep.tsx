"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  countTasks,
  openTasksSentence,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { ArrowRight, Loader2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { buttonClasses } from "../shared/page/classes";
import type { SetCurrentStep } from "./useStepsPage";
import { useStepTexts } from "./useStepTexts";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

/**
 * „Erledigt, weiter zu: …“ on the current step. Asks once, right there. Give
 * it the id of the current step as `key`, so the question closes when the
 * step changes. The customer gets an e-mail only with the tick for it; for
 * which steps it is set at first, the Vorlage says.
 */
export const AdvanceStep = ({
  step,
  next,
  change,
  customerEmail,
}: {
  step: { title?: string; tasks?: { done?: boolean }[] };
  next: { _id: unknown; title?: string };
  change: SetCurrentStep;
  /** Of the Anfrage; "" without one. */
  customerEmail: string;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { textOf } = useStepTexts();
  const [isAsking, setIsAsking] = useState(false);
  // null: as the Vorlage says.
  const [mailPicked, setMailPicked] = useState<boolean | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  const mailId = useId();

  // The buttons replace each other: keep the focus on them.
  useEffect(() => {
    if (isAsking) confirmRef.current?.focus();
    else if (wasAsking.current) startRef.current?.focus();
    wasAsking.current = isAsking;
  }, [isAsking]);

  if (!isAsking) {
    return (
      <button
        ref={startRef}
        type="button"
        onClick={() => setIsAsking(true)}
        className={buttonClasses(
          "primary",
          "relative z-10 mt-4 text-left max-sm:w-full"
        )}
      >
        <span className="min-w-0 break-words">
          {t(`Erledigt, weiter zu: ${next.title ?? ""}`)}
        </span>
        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    );
  }

  const { done, total } = countTasks(step.tasks as any);
  const openTasks = openTasksSentence(total - done);
  const hasMail = isOn("customerStepMail");
  const canMail = hasMail && !!customerEmail.trim();
  const sendsMail =
    canMail && (mailPicked ?? textOf(next.title).informCustomer);

  return (
    <div
      role="group"
      aria-label={t("Schritt abschließen")}
      className="relative z-10 mt-4 rounded-lg bg-gray-50 p-3 sm:p-4"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !change.isSaving) setIsAsking(false);
      }}
    >
      <p className="text-gray-900">
        {inParts(
          t(
            `Ist <1>„${step.title}“</1> erledigt? Dann läuft als Nächstes <2>„${next.title}“</2>.`
          ),
          (words) => (
            <strong>{words}</strong>
          ),
          (words) => (
            <strong>{words}</strong>
          )
        )}
      </p>
      {openTasks && (
        <p className="mt-1 font-medium text-amber-900">{t(openTasks)}</p>
      )}
      {hasMail && (
        <div className="mt-2">
          <label
            htmlFor={mailId}
            className={`flex min-h-[44px] items-center gap-3 text-gray-900 ${
              canMail ? "cursor-pointer" : "text-gray-600"
            }`}
          >
            <input
              id={mailId}
              type="checkbox"
              checked={sendsMail}
              disabled={!canMail || change.isSaving}
              onChange={(event) => setMailPicked(event.target.checked)}
              className="h-5 w-5 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
            />
            {t("Kunden per E-Mail informieren")}
          </label>
          {!canMail && (
            <p className="text-sm text-gray-600">
              {t("Nicht möglich: In der Anfrage steht keine E-Mail-Adresse.")}
            </p>
          )}
        </div>
      )}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          ref={confirmRef}
          type="button"
          disabled={change.isSaving}
          onClick={() => change.setCurrent(String(next._id), sendsMail)}
          className={buttonClasses("primary")}
        >
          {change.isSaving && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Ja, weiter")}
        </button>
        <button
          type="button"
          disabled={change.isSaving}
          onClick={() => setIsAsking(false)}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
      </div>
      {change.failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t("Das hat nicht geklappt. Bitte noch einmal versuchen.")}
        </p>
      )}
    </div>
  );
};

/**
 * Whether the e-mail to the customer went out. Above the list, because the
 * question is gone with the step.
 */
export const CustomerMailNotice = ({ change }: { change: SetCurrentStep }) => {
  const t = useT();
  if (!change.customerMail || change.isSaving) return null;
  return change.customerMail === "sent" ? (
    <p
      role="status"
      className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900"
    >
      {t("Der Kunde hat eine E-Mail bekommen.")}
    </p>
  ) : (
    <p
      role="alert"
      className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"
    >
      {t(
        "Weitergeschaltet, aber die E-Mail ging nicht hinaus. Bitte sagen Sie dem Kunden selbst Bescheid."
      )}
    </p>
  );
};

export default AdvanceStep;

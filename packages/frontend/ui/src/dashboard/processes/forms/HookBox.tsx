"use client";

import {
  type HookPlace,
  useGetProcessOverviewQuery,
  useRemoveHookMutation,
  useRenewHookMutation,
} from "@com.synergy/frontend-backend-dashboard/api/processes";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { AskFirst } from "../../calendar/AskFirst";
import { answerText } from "../../orders/answerText";
import { buttonClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

const day = (at: string | Date) => formatDay(todayInVienna(new Date(at)));

const Secret = ({ label, value }: { label: string; value: string }) => {
  const t = useT();
  const [isCopied, setIsCopied] = useState(false);
  return (
    <div>
      <p className="text-sm font-medium text-gray-900">{label}</p>
      <p className="mt-1 select-all break-all rounded-lg bg-white p-2 font-mono text-sm text-gray-900">
        {value}
      </p>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setIsCopied(true);
          } catch {
            // It can still be marked and copied by hand.
          }
        }}
        className={buttonClasses("flush")}
      >
        {isCopied ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
        {t(isCopied ? "Kopiert" : "Kopieren")}
      </button>
    </div>
  );
};

/**
 * The address and the key for another program: made once, shown once. `in`:
 * it starts this process. `out`: what we send is signed with it.
 */
export const HookBox = ({
  place,
  isStored = true,
}: {
  place: HookPlace;
  /** An address needs a process that is saved already. */
  isStored?: boolean;
}) => {
  const t = useT();
  const { data, isError, refetch } = useGetProcessOverviewQuery();
  const [renew, { data: fresh, isLoading, error, reset }] =
    useRenewHookMutation();
  const [remove, { error: removeError }] = useRemoveHookMutation();
  const isIn = place.kind === "in";
  const hook = data?.data.hooks.find(
    ({ kind, processId }) =>
      kind === place.kind && (!isIn || processId === place.processId)
  );
  const problem = error ?? removeError;

  if (isError) {
    return (
      <button
        type="button"
        onClick={() => void refetch()}
        className={buttonClasses("secondary")}
      >
        {t("Noch einmal versuchen")}
      </button>
    );
  }
  if (!data) {
    return <p className="text-sm text-gray-600">{t("Wird geladen …")}</p>;
  }
  if (!data.data.mayHaveHooks) {
    return (
      <p className="text-sm text-gray-700">
        {t(
          "Das ist auf diesem Server noch nicht eingerichtet. Bitte beim Betreiber melden."
        )}
      </p>
    );
  }
  if (!isStored) {
    return (
      <p className="text-sm text-gray-700">
        {t("Die Adresse erstellen Sie, sobald der Ablauf gespeichert ist.")}
      </p>
    );
  }
  const make = () => {
    reset();
    return renew(place);
  };
  return (
    <div className="space-y-3">
      {fresh ? (
        <div className="space-y-3 rounded-lg bg-amber-50 p-3">
          <p className="text-sm text-amber-900">
            {t(
              "Bitte gleich kopieren und im anderen Programm eintragen. Beides wird nur jetzt gezeigt."
            )}
          </p>
          {fresh.data.address && (
            <Secret label={t("Adresse")} value={fresh.data.address} />
          )}
          <Secret label={t("Schlüssel")} value={fresh.data.secret} />
        </div>
      ) : (
        <p className="text-sm text-gray-700">
          {hook
            ? [
                t(`Eingerichtet am ${day(hook.createdAt)}.`),
                hook.lastUsedAt
                  ? t(`Zuletzt benutzt am ${day(hook.lastUsedAt)}.`)
                  : isIn
                    ? t("Noch nie benutzt.")
                    : "",
              ]
                .filter(Boolean)
                .join(" ")
            : t(
                isIn
                  ? "Es gibt noch keine Adresse. Ohne sie kann kein Programm diesen Ablauf starten."
                  : "Es gibt noch keinen Schlüssel. Ohne ihn wird nichts hinausgeschickt."
              )}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {hook ? (
          <>
            <AskFirst
              className={buttonClasses("secondary")}
              disabled={isLoading}
              question={t(
                "Der bisherige Schlüssel gilt dann nicht mehr. Neu erstellen?"
              )}
              yes={t("Ja, neu erstellen")}
              onYes={make}
            >
              {t("Neu erstellen")}
            </AskFirst>
            <AskFirst
              className={buttonClasses("quiet", "!text-red-700")}
              question={t(
                isIn
                  ? "Dann kann kein Programm diesen Ablauf mehr starten. Entfernen?"
                  : "Dann wird nichts mehr hinausgeschickt. Entfernen?"
              )}
              yes={t("Ja, entfernen")}
              onYes={async () => {
                reset();
                await remove(place);
              }}
            >
              {t("Entfernen")}
            </AskFirst>
          </>
        ) : (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void make()}
            className={buttonClasses("secondary")}
          >
            {t(
              isIn ? "Adresse und Schlüssel erstellen" : "Schlüssel erstellen"
            )}
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(answerText(problem))}
        </p>
      )}
    </div>
  );
};

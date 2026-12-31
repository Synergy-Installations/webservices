"use client";

import { CalendarPlus } from "lucide-react";
import { useState } from "react";
import {
  useChangeCalendarLinkMutation,
  useGetCalendarLinkQuery,
} from "@com.synergy/frontend-backend-dashboard/api/personal";
import {
  ActionButton,
  CopyButton,
  ProblemText,
  Question,
} from "../offers/fields";
import { SettingsLoading } from "../settings/SettingsLoading";
import { settingsProblem } from "../settings/settingsProblem";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** „Kalender“: the own appointments in the calendar of the phone. */
export const CalendarLink = () => {
  const t = useT();
  const query = useGetCalendarLinkQuery();
  const [change, { isLoading, originalArgs, error }] =
    useChangeCalendarLinkMutation();
  const [asked, setAsked] = useState<"new" | "none" | null>(null);
  if (!query.data) return <SettingsLoading query={query} />;
  const { link } = query.data.data;
  const run = async (isWanted: boolean) => {
    const result = await change(isWanted);
    if (!("error" in result)) setAsked(null);
  };
  return (
    <div className="flex flex-col gap-4 text-sm text-gray-700">
      <p>
        {t(
          "Alle Ihre Termine und fälligen Schritte in Ihrem eigenen Kalender, zum Beispiel am Handy. Änderungen kommen von selbst nach."
        )}
      </p>
      {!link ? (
        <div>
          <ActionButton
            variant="primary"
            icon={CalendarPlus}
            isBusy={isLoading}
            onClick={() => run(true)}
          >
            {t("Kalender-Link erstellen")}
          </ActionButton>
        </div>
      ) : (
        <>
          <p className="break-all rounded-lg bg-gray-50 p-3 font-mono text-xs text-gray-900">
            {link}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={link.replace(/^https?:/, "webcal:")}
              className={buttonClasses("primary")}
            >
              {t("Zum Kalender hinzufügen")}
            </a>
            <CopyButton text={link}>{t("Link kopieren")}</CopyButton>
          </div>
          <p>
            {t(
              "In Google Kalender: „Weitere Kalender“, dann „Per URL“ und den Link einfügen. Geben Sie den Link nicht weiter: Wer ihn hat, sieht Ihre Termine."
            )}
          </p>
          {asked ? (
            <Question
              confirm={t(
                asked === "new" ? "Neuen Link erstellen" : "Abschalten"
              )}
              variant="danger"
              isBusy={isLoading}
              onConfirm={() => run(asked === "new")}
              onCancel={() => setAsked(null)}
            >
              {t(
                asked === "new"
                  ? "Der alte Link hört sofort auf. Sie müssen den neuen in Ihrem Kalender eintragen."
                  : "In Ihrem Kalender kommen dann keine Termine mehr an."
              )}
            </Question>
          ) : (
            <div className="flex flex-wrap gap-2">
              <ActionButton variant="flush" onClick={() => setAsked("new")}>
                {t("Neuen Link erstellen")}
              </ActionButton>
              <ActionButton variant="quiet" onClick={() => setAsked("none")}>
                {t("Link abschalten")}
              </ActionButton>
            </div>
          )}
        </>
      )}
      <ProblemText>
        {t(
          error && !(isLoading && originalArgs !== undefined)
            ? settingsProblem(error).message
            : null
        )}
      </ProblemText>
    </div>
  );
};

export default CalendarLink;

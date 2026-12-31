"use client";

import { useClerk } from "@clerk/nextjs";
import { useState } from "react";
import {
  useDeleteAccountMutation,
  useGetAccountQuery,
} from "@com.synergy/frontend-backend-dashboard/api/personal";
import {
  type AccountPage,
  DELETED_ACCOUNT,
  needsSuccessor,
} from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import {
  ActionButton,
  CheckField,
  Hint,
  ProblemText,
  Question,
} from "../offers/fields";
import { SettingsLoading } from "../settings/SettingsLoading";
import { settingsProblem } from "../settings/settingsProblem";
import { useT } from "../shared/language/useT";

/** „Konto löschen“: what goes, what stays, then a clear yes. */
export const DeleteAccount = () => {
  const query = useGetAccountQuery();
  const page = query.data?.data;
  return page ? <Decide page={page} /> : <SettingsLoading query={query} />;
};

const Decide = ({ page }: { page: AccountPage }) => {
  const t = useT();
  const { signOut } = useClerk();
  const [remove, { isLoading, isSuccess, error }] = useDeleteAccountMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [isRead, setIsRead] = useState(false);
  const [isReminded, setIsReminded] = useState(false);
  const alone = needsSuccessor(page.companies);
  const left = page.companies.filter(
    ({ isLastAdmin, isClosing }) => isLastAdmin && isClosing
  );

  const leave = async () => {
    if (!isRead) return setIsReminded(true);
    const result = await remove();
    if ("error" in result) return;
    // The login is gone already, so signing out may fail: go on anyway.
    await signOut().catch(() => undefined);
    window.location.assign("/");
  };

  if (isSuccess) {
    return (
      <p role="status" className="text-sm text-gray-900">
        {t("Ihr Konto ist gelöscht. Sie werden abgemeldet …")}
      </p>
    );
  }
  return (
    <div className="flex max-w-prose flex-col gap-4 text-sm text-gray-900">
      <div>
        <h3 className="font-semibold">{t("Das wird gelöscht")}</h3>
        <ul className="ml-5 mt-1 list-disc">
          <li>
            {t(
              `Ihre Anmeldung${page.emailAddress ? ` (${page.emailAddress})` : ""}, Ihr Name, Ihre Telefonnummer und Ihr Bild`
            )}
          </li>
          <li>{t("Ihre persönlichen Einstellungen und Mitteilungen")}</li>
          {page.companies.length > 0 && (
            <li>
              {t(
                `Ihr Zugang zu ${page.companies.map(({ name }) => `„${name}“`).join(", ")}`
              )}
            </li>
          )}
          {page.projects > 0 && (
            <li>
              {t(
                `Ihre Teilnahme an ${page.projects === 1 ? "einem Projekt" : `${page.projects} Projekten`}`
              )}
            </li>
          )}
        </ul>
      </div>
      <div>
        <h3 className="font-semibold">{t("Das bleibt")}</h3>
        <p className="mt-1">
          {t(
            `Was Sie für eine Firma geschrieben, hochgeladen oder eingetragen haben, gehört dieser Firma: Nachrichten, Fotos, Arbeitszeiten und Einträge im Protokoll. Dort steht dann „${DELETED_ACCOUNT}“ statt Ihres Namens. Auf unterschriebenen Papieren und Rechnungen bleibt Ihr Name.`
          )}
        </p>
        <p className="mt-2">
          {t(
            "Sind Sie Kunde einer Firma, bleiben auch deren Unterlagen zu Ihrem Projekt bestehen, mit Ihrem Namen und Ihrer Adresse. Möchten Sie, dass die Firma sie löscht, schreiben Sie ihr bitte."
          )}
        </p>
      </div>
      {alone.length > 0 ? (
        <Hint title={t("Zuerst ist noch etwas zu tun")}>
          {t(
            `Sie sind der einzige Administrator von ${alone.map(({ name }) => `„${name}“`).join(` ${t("und")} `)}. Machen Sie vorher jemand anderen zum Administrator. Oder beantragen Sie dort bei „Einstellungen“ unter „Daten“, dass die Firma geschlossen wird.`
          )}
        </Hint>
      ) : isAsking ? (
        <Question
          confirm={t("Mein Konto endgültig löschen")}
          variant="danger"
          isBusy={isLoading}
          onConfirm={leave}
          onCancel={() => {
            setIsAsking(false);
            setIsRead(false);
          }}
        >
          <p className="font-semibold">{t("Ihr Konto wirklich löschen?")}</p>
          <p className="mt-1">{t("Das lässt sich nicht rückgängig machen.")}</p>
          {left.length > 0 && (
            <p className="mt-1">
              {t(
                `${left.map(({ name }) => `„${name}“`).join(` ${t("und")} `)} wird gerade geschlossen. Ohne Ihr Konto kann das niemand mehr zurücknehmen, und niemand mehr die Daten holen.`
              )}
            </p>
          )}
          <CheckField
            label={t("Ich habe gelesen, was gelöscht wird und was bleibt.")}
            error={t(
              isReminded && !isRead ? "Bitte zuerst hier anhaken." : undefined
            )}
            checked={isRead}
            disabled={isLoading}
            onChange={setIsRead}
          />
        </Question>
      ) : (
        <div>
          <ActionButton variant="danger" onClick={() => setIsAsking(true)}>
            {t("Konto löschen …")}
          </ActionButton>
        </div>
      )}
      <ProblemText>
        {t(
          error
            ? settingsProblem(
                error,
                "Das Löschen hat nicht geklappt. Bitte gleich noch einmal versuchen."
              ).message
            : null
        )}
      </ProblemText>
    </div>
  );
};

export default DeleteAccount;

"use client";

import { useEffect } from "react";
import { useAuth, useClerk } from "@clerk/nextjs";
import { useGetMeQuery } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  forgetCompany,
  isChoiceOfOther,
} from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import {
  COMPANY_REFUSALS,
  isCompanyRefusal,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { useIsApp } from "../billing/inApp";
import { dayText } from "../billing/texts";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Is the tab in a company the person no longer belongs to? */
export const useLostCompany = (): boolean =>
  isCompanyRefusal(useGetMeQuery().error, "COMPANY_NOT_MEMBER");

/**
 * Instead of the page if the person was taken out of the company of this
 * tab. Nothing changes over silently: they go on themselves.
 */
export const LostCompany = () => {
  const t = useT();
  const { userId } = useAuth();
  // Somebody else worked here before: this person never lost anything.
  const isOfOther = !!userId && isChoiceOfOther(userId);
  useEffect(() => {
    if (!isOfOther) return;
    forgetCompany();
    window.location.reload();
  }, [isOfOther]);
  if (isOfOther) return null;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-bold text-gray-900">
        {t("Hier haben Sie keinen Zugang mehr")}
      </h1>
      <p className="max-w-prose text-gray-700">
        {t(
          "Sie gehören nicht mehr zu der Firma, in der Sie gerade gearbeitet haben. Wenn das nicht stimmt, fragen Sie bitte in deren Büro nach."
        )}
      </p>
      <button
        type="button"
        onClick={() => {
          forgetCompany();
          window.location.assign("/dashboard");
        }}
        className={buttonClasses("primary")}
      >
        {t("Zu meiner Übersicht")}
      </button>
    </main>
  );
};

/** Does this company want the person to sign in with its own account? */
export const useNeedsCompanyAccount = (): boolean =>
  isCompanyRefusal(useGetMeQuery().error, "COMPANY_SIGN_IN");

/** Instead of the page: „Nur noch mit dem Firmenkonto“. */
export const CompanyAccountNeeded = () => {
  const t = useT();
  const { signOut } = useClerk();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-bold text-gray-900">
        {t("Bitte mit dem Firmenkonto anmelden")}
      </h1>
      <p className="max-w-prose text-gray-700">
        {t(
          "Ihre Firma lässt Sie nur damit hinein. Geben Sie bei der Anmeldung die E-Mail-Adresse ein, die Sie in der Firma haben."
        )}
      </p>
      <button
        type="button"
        onClick={() => signOut({ redirectUrl: "/sign-in" })}
        className={buttonClasses("primary")}
      >
        {t("Abmelden und neu anmelden")}
      </button>
      <button
        type="button"
        onClick={() => {
          forgetCompany();
          window.location.assign("/dashboard");
        }}
        className={buttonClasses("quiet")}
      >
        {t("Zu meiner Übersicht")}
      </button>
    </main>
  );
};

/** There is a new version of the terms, and an admin has to say yes. */
const LegalNotice = () => {
  const t = useT();
  return (
    <p
      role="status"
      data-bottom-notice
      className="fixed inset-x-0 bottom-0 z-40 border-t border-cyan-200 bg-cyan-50 p-3 text-center text-sm text-cyan-900"
    >
      {t("Es gibt eine neue Fassung der Bedingungen.")}{" "}
      <Link
        href="/dashboard/einstellungen/rechtliches"
        className="font-semibold underline"
      >
        {t("Ansehen und zustimmen")}
      </Link>
    </p>
  );
};

/** The admins asked for the company to be closed; one of them can stop it. */
const ClosingNotice = ({ deleteFrom }: { deleteFrom: string }) => {
  const t = useT();
  return (
    <p
      role="status"
      data-bottom-notice
      className="fixed inset-x-0 bottom-0 z-40 border-t border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900"
    >
      {t(
        `Ihre Firma wird geschlossen. Ab ${dayText(deleteFrom)} werden die Daten gelöscht.`
      )}{" "}
      <Link
        href="/dashboard/einstellungen/daten"
        className="font-semibold underline"
      >
        {t("Ansehen oder zurücknehmen")}
      </Link>
    </p>
  );
};

/** Says on every page that the company is read-only or closed. */
export const CompanyStateNotice = () => {
  const t = useT();
  const me = useGetMeQuery().data?.data;
  const isApp = useIsApp();
  const state = me?.company?.state;
  if (!state) return null;
  if (me.deleteFrom && me.isAdmin && me.features?.companyClosing) {
    return <ClosingNotice deleteFrom={me.deleteFrom} />;
  }
  if (state === "active") {
    return me.hasToAccept && !me.awaitsRelease ? <LegalNotice /> : null;
  }
  // The apps may not lead to anything one can buy.
  const mayPay =
    !me.awaitsRelease && me.isAdmin && !!me.features?.subscriptions && !isApp;
  const needsPlan = state === "readOnly" && !!me.needsPlan && !isApp;
  return (
    <p
      role="status"
      data-bottom-notice
      className="fixed inset-x-0 bottom-0 z-40 border-t border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900"
    >
      {t(
        me.awaitsRelease
          ? "Ihre Firma ist angelegt und wird gerade freigegeben. Bis dahin können Sie nur lesen."
          : needsPlan
            ? "Ihrer Firma fehlt ein Paket. Bis dahin können Sie nur lesen."
            : COMPANY_REFUSALS[
                state === "closed" ? "COMPANY_CLOSED" : "COMPANY_READ_ONLY"
              ]
      )}
      {mayPay && (
        <>
          {" "}
          <Link
            href="/dashboard/einstellungen/abo"
            className="font-semibold underline"
          >
            {t(needsPlan ? "Paket wählen" : "Zum Abo")}
          </Link>
        </>
      )}
      {state === "closed" && me.isAdmin && !!me.features?.dataExport && (
        <>
          {" "}
          <Link
            href="/dashboard/einstellungen/daten"
            className="font-semibold underline"
          >
            {t("Daten holen")}
          </Link>
        </>
      )}
    </p>
  );
};

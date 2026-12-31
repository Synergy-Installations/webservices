"use client";

import { useGetMeQuery } from "@com.synergy/frontend-backend-dashboard/meApi";
import { forgetCompany } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import {
  COMPANY_REFUSALS,
  isCompanyRefusal,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { buttonClasses } from "../shared/page/classes";

/** Is the tab in a company the person no longer belongs to? */
export const useLostCompany = (): boolean =>
  isCompanyRefusal(useGetMeQuery().error, "COMPANY_NOT_MEMBER");

/**
 * Instead of the page if the person was taken out of the company of this
 * tab. Nothing changes over silently: they go on themselves.
 */
export const LostCompany = () => (
  <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
    <h1 className="text-xl font-bold text-gray-900">
      Hier haben Sie keinen Zugang mehr
    </h1>
    <p className="max-w-prose text-gray-700">
      Sie gehören nicht mehr zu der Firma, in der Sie gerade gearbeitet haben.
      Wenn das nicht stimmt, fragen Sie bitte in deren Büro nach.
    </p>
    <button
      type="button"
      onClick={() => {
        forgetCompany();
        window.location.assign("/dashboard");
      }}
      className={buttonClasses("primary")}
    >
      Zu meiner Übersicht
    </button>
  </main>
);

/** Says on every page that the company is read-only or closed. */
export const CompanyStateNotice = () => {
  const state = useGetMeQuery().data?.data.company?.state;
  if (!state || state === "active") return null;
  return (
    <p
      role="status"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900"
    >
      {
        COMPANY_REFUSALS[
          state === "closed" ? "COMPANY_CLOSED" : "COMPANY_READ_ONLY"
        ]
      }
    </p>
  );
};

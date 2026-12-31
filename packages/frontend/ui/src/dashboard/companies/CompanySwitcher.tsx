"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  chosenCompany,
  rememberCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import { usePathname } from "@com.synergy/frontend-shared-internationalization/routing";
import { useEffect, useState } from "react";
import { focusRing } from "../shared/page/classes";
import { openCompany } from "./openCompany";

/**
 * Which company the person works in, and the way to another one. Nothing for
 * everybody who belongs to one company only.
 */
export const CompanySwitcher = ({ className = "" }: { className?: string }) => {
  const { me } = useAccess();
  const pathname = usePathname();
  const [isBusy, setIsBusy] = useState(false);
  const mayChoose = !!me?.mayChooseCompany;
  const companyId = me?.company.id;

  // The tab stays where it is, whatever is chosen in another one. Links and
  // downloads only know the last choice: make it that of the tab in front.
  useEffect(() => {
    if (!mayChoose || !companyId) return;
    const remember = () => {
      // Never over a choice that was just made.
      if (document.visibilityState === "visible") {
        rememberCompany(chosenCompany() ?? companyId);
      }
    };
    remember();
    document.addEventListener("visibilitychange", remember);
    window.addEventListener("focus", remember);
    return () => {
      document.removeEventListener("visibilitychange", remember);
      window.removeEventListener("focus", remember);
    };
  }, [mayChoose, companyId]);

  if (!me || !mayChoose) return null;
  return (
    <label className={`flex min-w-0 items-center ${className}`}>
      <span className="sr-only">Firma wechseln</span>
      <select
        value={me.company.id}
        disabled={isBusy}
        onChange={(event) => {
          setIsBusy(true);
          // A project belongs to one company: with another one to the list.
          openCompany(
            event.target.value,
            pathname.includes("/submits/") ? "/dashboard" : undefined
          );
        }}
        className={`min-h-[44px] w-full min-w-0 truncate rounded-lg border border-gray-300 bg-white py-1 pl-3 pr-8 text-sm font-medium text-gray-800 disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
      >
        {me.companies.map((company) => (
          <option key={company.id} value={company.id}>
            {company.name}
            {company.state === "readOnly" && " (nur lesen)"}
            {company.state === "closed" && " (geschlossen)"}
          </option>
        ))}
      </select>
    </label>
  );
};

export default CompanySwitcher;

"use client";

import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { STATE_NAMES } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { formatUntil } from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  chosenCompany,
  rememberCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  Link,
  usePathname,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { useEffect, useState } from "react";
import { focusRing } from "../shared/page/classes";
import { CompanyMark } from "./CompanyMark";
import { openCompany } from "./openCompany";
import { useT } from "../shared/language/useT";

/**
 * Which company the person works in, the way to another one, and where they
 * are only a guest. Nothing for everybody who has one company and no more.
 */
export const CompanySwitcher = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { me } = useAccess();
  const { isOn } = useFeatures();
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

  if (!me) return null;
  const isMember = me.companies.some(({ id }) => id === companyId);
  // Whoever belongs to no company is a guest everywhere: nothing to tell
  // apart.
  const guestOf = isMember
    ? (me.guestOf ?? []).filter(({ id }) => id !== companyId)
    : [];
  if (!mayChoose && !guestOf.length) return null;

  const open = (id: string) => {
    if (id === companyId) return;
    setIsBusy(true);
    // A project belongs to one company: with another one to the list.
    openCompany(id, pathname.includes("/submits/") ? "/dashboard" : undefined);
  };
  const current = me.companies.find(({ id }) => id === companyId);

  return (
    <Menu as="div" className={`flex min-w-0 items-center ${className}`}>
      <MenuButton
        disabled={isBusy}
        className={`inline-flex min-h-[44px] min-w-0 items-center gap-2 rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm font-medium text-gray-800 hover:border-gray-400 disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
      >
        <CompanyMark
          company={current ?? me.company}
          className="h-7 w-7 max-w-[4rem]"
        />
        <span className="truncate">{me.company.name}</span>
        <ChevronsUpDown
          className="h-4 w-4 shrink-0 text-gray-500"
          aria-hidden="true"
        />
        <span className="sr-only">{t("Firma wechseln")}</span>
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        className="z-50 mt-1 max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
      >
        {(mayChoose ? me.companies : []).map((company) => (
          <MenuItem key={company.id}>
            <button
              type="button"
              aria-current={company.id === companyId ? "true" : undefined}
              onClick={() => open(company.id)}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-gray-900 data-[focus]:bg-gray-100"
            >
              <CompanyMark company={company} className="h-8 w-8 max-w-[4rem]" />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">
                  {company.name}
                </span>
                {company.support ? (
                  <span className="block text-amber-800">
                    {t(`Als Hilfe, bis ${formatUntil(company.support.until)}`)}
                  </span>
                ) : (
                  company.state !== "active" && (
                    <span className="block text-gray-600">
                      {t(STATE_NAMES[company.state])}
                    </span>
                  )
                )}
              </span>
              {company.id === companyId && (
                <Check
                  className="h-5 w-5 shrink-0 text-cyan-700"
                  aria-hidden="true"
                />
              )}
            </button>
          </MenuItem>
        ))}
        {isOn("companySignUp") && (
          <MenuItem>
            <Link
              href="/dashboard/firma-anlegen"
              className="flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-cyan-700 data-[focus]:bg-gray-100"
            >
              <Plus className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t("Eigene Firma anlegen")}
            </Link>
          </MenuItem>
        )}
        {guestOf.length > 0 && (
          <div
            className={`px-3 py-2 text-sm text-gray-600 ${mayChoose ? "mt-1 border-t border-gray-100" : ""}`}
          >
            <p>
              {t("Gast bei")}{" "}
              <span className="font-medium text-gray-900">
                {guestOf.map(({ name }) => name).join(", ")}
              </span>
            </p>
            <p className="mt-0.5">
              {t("Diese Projekte stehen in Ihrer Liste dabei.")}
            </p>
          </div>
        )}
      </MenuItems>
    </Menu>
  );
};

export default CompanySwitcher;

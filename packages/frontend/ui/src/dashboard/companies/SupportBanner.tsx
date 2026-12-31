"use client";

import { LifeBuoy } from "lucide-react";
import { useEffect } from "react";
import {
  formatUntil,
  SUPPORT_LEVELS,
} from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import {
  type MeData,
  useGetMeQuery,
} from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  COMPANY_BASE_DOMAIN,
  OPERATOR_COMPANY,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { buttonClasses } from "../shared/page/classes";
import { openCompany } from "./openCompany";
import { useT } from "../shared/language/useT";

/** Longer ones would run out at once in the browser. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * Part of the menu bar as long as somebody of SYNERGIE is in a company that
 * let them in: in which one, what they may do, until when, and the way out.
 * Its height is `--notice-height`, set by the layout.
 */
export const SupportBanner = ({ me }: { me: MeData }) => {
  const t = useT();
  const { refetch } = useGetMeQuery();
  const until = me.support?.until;

  // When the time is over the server says no; ask it then.
  useEffect(() => {
    if (!until) return;
    const left = new Date(until).getTime() - Date.now();
    const timer = window.setTimeout(
      () => void refetch(),
      Math.min(Math.max(left, 0) + 1000, MAX_TIMER_MS)
    );
    return () => window.clearTimeout(timer);
  }, [until, refetch]);

  if (!me.support) return null;
  const leave = () => {
    if (me.mayChooseCompany) openCompany(OPERATOR_COMPANY.id, "/dashboard");
    // Under the address of the company only this company is open.
    else window.location.assign(`https://${COMPANY_BASE_DOMAIN}/dashboard`);
  };
  return (
    <div
      role="status"
      className="flex h-[var(--notice-height)] items-center justify-center gap-3 bg-amber-300 px-3 text-sm text-gray-900"
    >
      <LifeBuoy className="hidden h-5 w-5 shrink-0 sm:block" aria-hidden />
      <p className="line-clamp-3 min-w-0 leading-snug">
        <span className="font-semibold">
          {t(`Sie sind als Hilfe bei ${me.company.name}`)}
        </span>{" "}
        {t(
          `– ${SUPPORT_LEVELS[me.support.level].label.toLowerCase()}, bis ${formatUntil(me.support.until)}`
        )}
      </p>
      <button
        type="button"
        onClick={leave}
        className={buttonClasses(
          "secondary",
          "!min-h-[36px] shrink-0 !px-3 !py-1"
        )}
      >
        {t("Verlassen")}
      </button>
    </div>
  );
};

export default SupportBanner;

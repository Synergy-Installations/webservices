"use client";

import { usePathname } from "next/navigation";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetStepQuery } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { UnreadBadge } from "../../messages/UnreadBadge";
import { useUnread } from "../../messages/useUnread";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface SingleStepTabsProps {
  params: { id: string; stepId?: string };
}

const TABS = [
  // The addresses are in e-mails: keep them.
  { path: "general", label: "Beschreibung" },
  { path: "chat", label: "Nachrichten" },
  { path: "assets", label: "Dokumente" },
  { path: "settings", label: "Einstellungen" },
];

/**
 * The parts of one step, below its name. Quiet on purpose: the tabs of the
 * Anfrage are the first level. „Einstellungen“ only for who may change who
 * takes part in the step.
 */
export const SingleStepTabs = ({
  params: { id, stepId },
}: SingleStepTabsProps) => {
  const t = useT();
  const active = usePathname()?.split("/").filter(Boolean).pop();

  const access = useAccess();
  const unread = useUnread().ofPlace(id, stepId);
  const { data } = useGetStepQuery(
    { submitId: id, stepId: stepId ?? "" },
    { skip: !stepId }
  );
  const step = data?.data?.step;
  const maySettings =
    access.canManageContentAccess(step, "steps") ||
    access.contentCapabilities(step, "steps").assignRights;

  return (
    <nav
      aria-label={t("Bereiche des Schritts")}
      className="mt-3 border-b border-gray-200"
    >
      <ul className="-ml-2 flex flex-wrap">
        {TABS.filter(
          ({ path }) => path !== "settings" || maySettings || active === path
        ).map(({ path, label }) => {
          const isActive = path === active;
          return (
            <li key={path}>
              <Link
                href={`/dashboard/submits/${id}/steps/${stepId}/${path}`}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-[44px] items-center gap-2 border-b-2 px-2 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-700 ${
                  isActive
                    ? "border-gray-900 font-semibold text-gray-900"
                    : "border-transparent font-medium text-gray-600 hover:border-gray-300 hover:text-gray-900"
                }`}
              >
                {t(label)}
                {path === "chat" && <UnreadBadge count={unread} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default SingleStepTabs;

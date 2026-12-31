"use client";

import { useGetWaitingQuery } from "@com.synergy/frontend-backend-dashboard/api/today";
import { WAITING_KINDS } from "@com.synergy/frontend-backend-dashboard/daily/waiting";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronRight, Hourglass } from "lucide-react";
import { useState } from "react";
import { Card } from "../shared/page/Card";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const SHOWN = 6;

/** What stands still until this person decides. Nothing without any. */
export const WaitingTile = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const { data } = useGetWaitingQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const waiting = data?.data.waiting ?? [];
  if (!waiting.length) return null;
  return (
    <Card title={t("Wartet auf Sie")} icon={Hourglass} className={className}>
      <ul className="-mx-2">
        {(showAll ? waiting : waiting.slice(0, SHOWN)).map((entry) => (
          <li key={entry.key}>
            <Link
              href={entry.path}
              className={`flex min-h-[52px] items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50 ${focusRing}`}
            >
              <span className="min-w-0 flex-1 break-words">
                <span className="block font-medium text-gray-900">
                  {t(WAITING_KINDS[entry.kind])}
                </span>
                <span className="block text-sm text-gray-600">
                  {entry.title} · {entry.detail}
                </span>
              </span>
              <ChevronRight
                className="h-5 w-5 shrink-0 text-gray-400 max-sm:hidden"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
      {waiting.length > SHOWN && !showAll && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className={buttonClasses("flush", "mt-1")}
        >
          {t(`Alle ${waiting.length} anzeigen`)}
        </button>
      )}
    </Card>
  );
};

export default WaitingTile;

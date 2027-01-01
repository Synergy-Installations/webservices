"use client";

import { Inbox } from "lucide-react";
import { useGetWaitingProjectsQuery } from "@com.synergy/frontend-backend-dashboard/api/requests";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Card } from "../shared/page/Card";
import { focusRing, linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const SHOWN = 5;

/** The projects that wait longest for something. Nothing without any. */
export const MissingTile = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { canSearchUsers } = useAccess();
  const { isOn } = useFeatures();
  const isSkipped = !canSearchUsers || !isOn("customerRequests");
  const { data } = useGetWaitingProjectsQuery(undefined, { skip: isSkipped });
  const waiting = (data?.data.projects ?? []).filter(
    ({ missing }) => missing.length
  );
  if (isSkipped || !waiting.length) return null;
  return (
    <Card
      title={t("Warten auf Kunden")}
      icon={Inbox}
      className={className}
      action={
        <Link
          href="/dashboard/warten"
          className={`inline-block py-3 text-sm ${linkClasses}`}
        >
          {t("Alle ansehen")}
        </Link>
      }
    >
      <ul className="-mx-2">
        {waiting.slice(0, SHOWN).map(({ submitId, name, count, days }) => (
          <li key={submitId}>
            <Link
              href={`/dashboard/submits/${submitId}`}
              className={`block min-h-[52px] break-words rounded-lg px-2 py-1.5 hover:bg-gray-50 ${focusRing}`}
            >
              <span className="block font-medium text-gray-900">{name}</span>
              <span className="block text-sm text-gray-600">
                {t(`${count.there} von ${count.all} da`)}
                {" · "}
                {t(
                  days === 1
                    ? "seit 1 Tag"
                    : days
                      ? `seit ${days} Tagen`
                      : "seit heute"
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
};

export default MissingTile;

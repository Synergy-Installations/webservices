"use client";

import { useGetNoticesQuery } from "@com.synergy/frontend-backend-dashboard/api/notices";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Bell } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { usePageVisible } from "../messages/usePageVisible";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const NoticePanel = dynamic(() => import("./NoticePanel"), { ssr: false });
const POLL_MS = 60_000;

/** The bell in the header, with how many are new. */
export const NoticeBell = () => {
  const t = useT();
  const isOff = !useFeatures().isOn("notificationCenter");
  const isVisible = usePageVisible(() => {
    // A query that is skipped cannot be asked again.
    if (!isOff) refetch();
  });
  const { data, refetch } = useGetNoticesQuery(undefined, {
    skip: isOff,
    pollingInterval: isVisible ? POLL_MS : 0,
  });
  const [isOpen, setIsOpen] = useState(false);
  if (isOff) return null;
  const unread = data?.data.unread ?? 0;
  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">
          {t(`Mitteilungen${unread ? `, ${unread} neue` : ""}`)}
        </span>
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 min-w-[1.125rem] rounded-full bg-red-700 px-1 text-center text-xs font-semibold leading-[1.125rem] text-white"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {isOpen && <NoticePanel onClose={() => setIsOpen(false)} />}
    </>
  );
};

"use client";

import { useGetSubmitsQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { MessageSquare } from "lucide-react";
import { UnreadBadge } from "../../messages/UnreadBadge";
import { useUnread } from "../../messages/useUnread";
import { Card } from "../../shared/page/Card";
import { focusRing } from "../../shared/page/classes";
import { getSubmitTitle } from "../../submits/submitDisplay";
import { useT } from "../../shared/language/useT";

const SHOWN = 5;

/** Anfragen with messages this person has not read. Nothing without any. */
export const UnreadTile = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const unread = useUnread();
  const { data } = useGetSubmitsQuery();
  const submits: any[] = Array.isArray(data?.data) ? data.data : [];
  const waiting = submits
    .map((submit) => ({
      submit,
      count: unread.ofSubmit(String(submit._id)),
    }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  if (!waiting.length) return null;
  return (
    <Card
      title={t("Ungelesene Nachrichten")}
      icon={MessageSquare}
      className={className}
    >
      <ul className="-mx-2">
        {waiting.slice(0, SHOWN).map(({ submit, count }) => (
          <li key={String(submit._id)}>
            <Link
              href={`/dashboard/submits/${submit._id}/chats`}
              className={`flex min-h-[44px] items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50 ${focusRing}`}
            >
              <span className="min-w-0 break-words font-medium text-gray-900">
                {getSubmitTitle(submit, t).title}
              </span>
              <UnreadBadge count={count} />
            </Link>
          </li>
        ))}
      </ul>
      {waiting.length > SHOWN && (
        <p className="mt-1 text-sm text-gray-600">
          {t(`und ${waiting.length - SHOWN} weitere`)}
        </p>
      )}
    </Card>
  );
};

export default UnreadTile;

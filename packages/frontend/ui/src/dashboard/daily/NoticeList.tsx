"use client";

import {
  useGetNoticesQuery,
  useMuteProjectMutation,
  useReadNoticesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/notices";
import type { NoticeRow } from "@com.synergy/frontend-backend-dashboard/daily/notices";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Bell, BellOff, BellRing } from "lucide-react";
import { useState } from "react";
import { ActionButton, ProblemText, QueryState } from "../offers/fields";
import { problemOf } from "../offers/problem";
import { EmptyState } from "../shared/page/EmptyState";
import { focusRing, linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Vienna" });
const TIME = new Intl.DateTimeFormat("de-AT", {
  timeZone: "Europe/Vienna",
  hour: "2-digit",
  minute: "2-digit",
});

/** „14:05“ today, else the day. */
const when = (at: string): string => {
  const day = DAY.format(new Date(at));
  return day === DAY.format(new Date())
    ? TIME.format(new Date(at))
    : formatDay(day);
};

const Entry = ({
  notice,
  onOpen,
}: {
  notice: NoticeRow;
  onOpen?: () => void;
}) => {
  const t = useT();
  const [read] = useReadNoticesMutation();
  const [mute, muting] = useMuteProjectMutation();
  const { submitId, isMuted, isNew } = notice;
  return (
    <li className={`flex items-start ${isNew ? "bg-cyan-50" : ""}`}>
      <Link
        href={notice.path}
        onClick={() => {
          if (isNew) void read({ id: notice._id });
          onOpen?.();
        }}
        className={`min-w-0 flex-1 rounded-lg px-3 py-3 text-sm hover:bg-gray-50 ${focusRing}`}
      >
        <span
          className={`block break-words text-gray-900 ${isNew ? "font-semibold" : ""}`}
        >
          {isNew && <span className="sr-only">{t("Neu:")} </span>}
          {t(notice.text)}
        </span>
        <span className="mt-0.5 block break-words text-gray-600">
          {[notice.projectName, when(notice.at), isMuted && t("stumm")]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </Link>
      {submitId && (
        <button
          type="button"
          disabled={muting.isLoading}
          onClick={() => void mute({ submitId, muted: !isMuted })}
          title={t(
            isMuted ? "Projekt wieder melden" : "Projekt stumm schalten"
          )}
          className={`m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 ${focusRing}`}
        >
          {isMuted ? (
            <BellRing className="h-4 w-4" aria-hidden="true" />
          ) : (
            <BellOff className="h-4 w-4" aria-hidden="true" />
          )}
          <span className="sr-only">
            {t(isMuted ? "Projekt wieder melden" : "Projekt stumm schalten")}
          </span>
        </button>
      )}
    </li>
  );
};

/** What is new for the person, newest first. */
export const NoticeList = ({ onOpen }: { onOpen?: () => void }) => {
  const t = useT();
  const query = useGetNoticesQuery();
  const [read, reading] = useReadNoticesMutation();
  const [problem, setProblem] = useState("");
  const list = query.data?.data;
  if (!list) {
    return (
      <QueryState
        query={query}
        failed={t("Die Mitteilungen konnten nicht geladen werden.")}
      />
    );
  }
  return (
    <>
      <div className="mb-2 flex min-h-[44px] flex-wrap items-center justify-between gap-2">
        <Link
          href="/dashboard/ich/mitteilungen"
          onClick={onOpen}
          className={`text-sm ${linkClasses}`}
        >
          {t("Einstellen")}
        </Link>
        {list.unread > 0 && (
          <ActionButton
            variant="quiet"
            isBusy={reading.isLoading}
            onClick={async () => {
              setProblem("");
              const answer = await read({ all: true });
              if ("error" in answer) {
                setProblem(problemOf(answer.error).message);
              }
            }}
          >
            {t("Alle gelesen")}
          </ActionButton>
        )}
      </div>
      <ProblemText>{t(problem)}</ProblemText>
      {list.rows.length ? (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
          {list.rows.map((notice) => (
            <Entry key={notice._id} notice={notice} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={Bell} title={t("Nichts Neues")} />
      )}
    </>
  );
};

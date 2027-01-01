"use client";

import { useGetProcessRunsQuery } from "@com.synergy/frontend-backend-dashboard/api/processes";
import type { LogFilter } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { useState } from "react";
import { ChoiceBar } from "../builder/ChoiceBar";
import { SettingsLoading } from "../settings/SettingsLoading";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { RunCard } from "./RunCard";

const FILTERS: Record<LogFilter, string> = {
  all: "Alle",
  live: "Läuft noch",
  stuck: "Hängt",
};

/** Some runs, and a button for those before them. */
const LogPage = ({
  processId,
  filter,
  before,
  wanted,
  isLast,
  onMore,
}: {
  processId?: string;
  filter: LogFilter;
  before?: string;
  wanted: string | null;
  isLast: boolean;
  onMore: (before: string) => void;
}) => {
  const t = useT();
  const query = useGetProcessRunsQuery(
    { process: processId, filter, before },
    { refetchOnMountOrArgChange: true }
  );
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  const { runs, hasMore } = data;
  if (!runs.length) {
    return before ? null : (
      <p className="text-sm text-gray-700">
        {t(
          filter === "stuck"
            ? "Nichts hängt."
            : filter === "live"
              ? "Gerade läuft nichts."
              : "Noch ist nichts gelaufen."
        )}
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-gray-100">
        {runs.map((run) => (
          <RunCard
            key={run._id}
            run={run}
            mayManage
            showsProject
            isWanted={run._id === wanted}
          />
        ))}
      </ul>
      {hasMore && isLast && (
        <button
          type="button"
          onClick={() => onMore(runs[runs.length - 1].startedAt)}
          className={buttonClasses("secondary", "mt-3")}
        >
          {t("Ältere zeigen")}
        </button>
      )}
    </>
  );
};

/** „Protokoll“: what ran, in which project, and what came of it. */
export const LogPanel = ({
  processId,
  wanted = null,
}: {
  /** None: of all processes. */
  processId?: string;
  /** The run somebody was sent here for. */
  wanted?: string | null;
}) => {
  const t = useT();
  const [filter, setFilter] = useState<LogFilter>("all");
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  return (
    <div className="max-w-2xl">
      <ChoiceBar
        label={t("Welche zeigen?")}
        choices={(Object.keys(FILTERS) as LogFilter[]).map((key) => ({
          key,
          name: t(FILTERS[key]),
        }))}
        value={filter}
        onChange={(next) => {
          setFilter(next);
          setPages([undefined]);
        }}
      />
      {pages.map((before, index) => (
        <LogPage
          key={`${filter}-${before ?? ""}`}
          processId={processId}
          filter={filter}
          before={before}
          wanted={wanted}
          isLast={index === pages.length - 1}
          onMore={(next) => setPages([...pages, next])}
        />
      ))}
    </div>
  );
};

export default LogPanel;

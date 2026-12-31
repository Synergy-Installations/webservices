"use client";

import { ChevronRight, Megaphone, MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { textMatches } from "@com.synergy/frontend-backend-dashboard/platform/searchText";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { TextField } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { useViewer } from "../shared/viewer";
import { HELP_GROUPS, helpTopics, type HelpTopic, textOf } from "./help/topics";
import { useHelp } from "./help/useHelp";

const HELP = "/dashboard/hilfe";

/** /dashboard/hilfe: every topic of the person, with a search. */
export const HelpPage = () => {
  const { hasTopics, canAsk, hasNews, isLoading } = useHelp();
  if (isLoading) {
    return (
      <PageShell title="Hilfe">
        <p role="status" className="text-sm text-gray-600">
          Wird geladen…
        </p>
      </PageShell>
    );
  }
  return (
    <PageShell
      title="Hilfe"
      action={
        <div className="flex flex-wrap gap-2">
          {hasNews && (
            <Link href={`${HELP}/neues`} className={buttonClasses()}>
              <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
              Was ist neu
            </Link>
          )}
          {canAsk && (
            <Link href={`${HELP}/frage`} className={buttonClasses()}>
              <MessageCircleQuestion
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              SYNERGIE fragen
            </Link>
          )}
        </div>
      }
    >
      {hasTopics ? (
        <Topics canAsk={canAsk} />
      ) : (
        !canAsk &&
        !hasNews && <EmptyState title="Hier gibt es noch keine Hilfe." />
      )}
    </PageShell>
  );
};

const Topics = ({ canAsk }: { canAsk: boolean }) => {
  const { viewer } = useViewer();
  const { isOn } = useFeatures();
  const [query, setQuery] = useState("");
  const all = helpTopics(viewer, isOn);
  const found = query.trim()
    ? all.filter((topic) => textMatches(query, textOf(topic, isOn)))
    : all;
  return (
    <div className="flex flex-col gap-4">
      <TextField
        label="Wobei brauchen Sie Hilfe?"
        type="search"
        placeholder="Zum Beispiel: Termin"
        value={query}
        onChange={setQuery}
      />
      <p role="status" className="sr-only">
        {query.trim() && `${found.length} gefunden`}
      </p>
      {!found.length && (
        <EmptyState
          title="Dazu gibt es keine Hilfeseite."
          action={
            canAsk && (
              <Link href={`${HELP}/frage`} className={buttonClasses()}>
                SYNERGIE fragen
              </Link>
            )
          }
        >
          Vielleicht hilft ein anderes Wort.
        </EmptyState>
      )}
      {(Object.keys(HELP_GROUPS) as (keyof typeof HELP_GROUPS)[]).map(
        (group) => {
          const topics = found.filter((topic) => topic.group === group);
          return (
            topics.length > 0 && (
              <Card key={group} title={HELP_GROUPS[group]}>
                <TopicList topics={topics} />
              </Card>
            )
          );
        }
      )}
    </div>
  );
};

const TopicList = ({ topics }: { topics: readonly HelpTopic[] }) => (
  <ul className="-mx-2 grid sm:grid-cols-2">
    {topics.map(({ key, title, short }) => (
      <li key={key}>
        <Link
          href={`${HELP}/${key}`}
          className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-2 py-2.5 hover:bg-gray-50 ${focusRing}`}
        >
          <span className="min-w-0 text-sm">
            <span className="block font-medium text-gray-900">{title}</span>
            <span className="block text-gray-600">{short}</span>
          </span>
          <ChevronRight
            className="h-4 w-4 shrink-0 text-gray-400"
            aria-hidden="true"
          />
        </Link>
      </li>
    ))}
  </ul>
);

export default HelpPage;

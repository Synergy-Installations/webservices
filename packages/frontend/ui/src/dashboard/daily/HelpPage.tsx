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
import { TourLink } from "../tour/TourLink";
import { HELP_GROUPS, helpTopics, type HelpTopic, textOf } from "./help/topics";
import { useHelp } from "./help/useHelp";
import { useT } from "../shared/language/useT";

const HELP = "/dashboard/hilfe";

/** /dashboard/hilfe: every topic of the person, with a search. */
export const HelpPage = () => {
  const t = useT();
  const { hasTopics, canAsk, hasNews, hasTour, isLoading } = useHelp();
  if (isLoading) {
    return (
      <PageShell title={t("Hilfe")}>
        <p role="status" className="text-sm text-gray-600">
          {t("Wird geladen…")}
        </p>
      </PageShell>
    );
  }
  return (
    <PageShell
      title={t("Hilfe")}
      action={
        <div className="flex flex-wrap gap-2">
          {hasNews && (
            <Link href={`${HELP}/neues`} className={buttonClasses()}>
              <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("Was ist neu")}
            </Link>
          )}
          {canAsk && (
            <Link href={`${HELP}/frage`} className={buttonClasses()}>
              <MessageCircleQuestion
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              {t("SYNERGIE fragen")}
            </Link>
          )}
        </div>
      }
    >
      {hasTour && <TourLink className="mb-4" />}
      {hasTopics ? (
        <Topics canAsk={canAsk} />
      ) : (
        !canAsk &&
        !hasNews &&
        !hasTour && <EmptyState title={t("Hier gibt es noch keine Hilfe.")} />
      )}
    </PageShell>
  );
};

const Topics = ({ canAsk }: { canAsk: boolean }) => {
  const t = useT();
  const { viewer } = useViewer();
  const { isOn } = useFeatures();
  const [query, setQuery] = useState("");
  const all = helpTopics(viewer, isOn);
  const found = query.trim()
    ? all.filter((topic) => textMatches(query, textOf(topic, isOn, t)))
    : all;
  return (
    <div className="flex flex-col gap-4">
      <TextField
        label={t("Wobei brauchen Sie Hilfe?")}
        type="search"
        placeholder={t("Zum Beispiel: Termin")}
        value={query}
        onChange={setQuery}
      />
      <p role="status" className="sr-only">
        {query.trim() && t(`${found.length} gefunden`)}
      </p>
      {!found.length && (
        <EmptyState
          title={t("Dazu gibt es keine Hilfeseite.")}
          action={
            canAsk && (
              <Link href={`${HELP}/frage`} className={buttonClasses()}>
                {t("SYNERGIE fragen")}
              </Link>
            )
          }
        >
          {t("Vielleicht hilft ein anderes Wort.")}
        </EmptyState>
      )}
      {(Object.keys(HELP_GROUPS) as (keyof typeof HELP_GROUPS)[]).map(
        (group) => {
          const topics = found.filter((topic) => topic.group === group);
          return (
            topics.length > 0 && (
              <Card key={group} title={t(HELP_GROUPS[group])}>
                <TopicList topics={topics} />
              </Card>
            )
          );
        }
      )}
    </div>
  );
};

const TopicList = ({ topics }: { topics: readonly HelpTopic[] }) => {
  const t = useT();
  return (
    <ul className="-mx-2 grid sm:grid-cols-2">
      {topics.map(({ key, title, short }) => (
        <li key={key}>
          <Link
            href={`${HELP}/${key}`}
            className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-2 py-2.5 hover:bg-gray-50 ${focusRing}`}
          >
            <span className="min-w-0 text-sm">
              <span className="block font-medium text-gray-900">
                {t(title)}
              </span>
              <span className="block text-gray-600">{t(short)}</span>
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
};

export default HelpPage;

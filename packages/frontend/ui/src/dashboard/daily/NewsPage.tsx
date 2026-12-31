"use client";

import { useEffect } from "react";
import { useGetNewsQuery } from "@com.synergy/frontend-backend-dashboard/api/help";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { LegalTextBody } from "../companies/LegalTextBody";
import { QueryState } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { noteNewsSeen } from "./help/unseenNews";
import { useHelp } from "./help/useHelp";
import { useT } from "../shared/language/useT";

/** /dashboard/hilfe/neues: „Was ist neu“, written by SYNERGIE. */
export const NewsPage = () => {
  const t = useT();
  const { hasNews, hasTopics, canAsk, isLoading } = useHelp();
  const query = useGetNewsQuery(undefined, { skip: !hasNews });
  const news = query.data?.data;
  const newest = news?.[0]?.id;
  useEffect(() => {
    if (newest) noteNewsSeen(newest);
  }, [newest]);
  return (
    <PageShell
      title={t("Was ist neu")}
      action={
        (hasTopics || canAsk) && (
          <Link href="/dashboard/hilfe" className={buttonClasses("quiet")}>
            {t("Zur Hilfe")}
          </Link>
        )
      }
    >
      {!hasNews && !isLoading ? (
        <EmptyState title={t("Hier gibt es keine Neuigkeiten.")} />
      ) : !news ? (
        <QueryState
          query={query}
          failed={t("Die Neuigkeiten konnten nicht geladen werden.")}
        />
      ) : news.length ? (
        <div className="flex max-w-3xl flex-col gap-4">
          {news.map(({ id, title, text, day }) => (
            <Card key={id} title={title}>
              <p className="-mt-2 mb-2 text-xs text-gray-600">
                {formatDay(day)}
              </p>
              <div className="max-w-prose">
                <LegalTextBody text={{ text, services: [] }} />
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState title={t("Noch keine Neuigkeiten.")} />
      )}
    </PageShell>
  );
};

export default NewsPage;

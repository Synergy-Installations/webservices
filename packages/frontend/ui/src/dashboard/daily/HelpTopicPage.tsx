"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Card } from "../shared/page/Card";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { useViewer } from "../shared/viewer";
import { ShowTopic } from "../tour/TourLink";
import { helpTopics, partsOf } from "./help/topics";
import { useHelp } from "./help/useHelp";
import { useT } from "../shared/language/useT";

const HELP = "/dashboard/hilfe";

/** /dashboard/hilfe/<topic> */
export const HelpTopicPage = ({ topicKey }: { topicKey: string }) => {
  const t = useT();
  const { viewer } = useViewer();
  const { isOn } = useFeatures();
  const { hasTopics, canAsk, isLoading } = useHelp();
  const topic =
    hasTopics && helpTopics(viewer, isOn).find(({ key }) => key === topicKey);
  if (isLoading || !topic) {
    return (
      <PageShell title={t("Hilfe")}>
        {isLoading ? (
          <p role="status" className="text-sm text-gray-600">
            {t("Wird geladen…")}
          </p>
        ) : (
          <EmptyState
            title={t("Diese Hilfeseite gibt es nicht.")}
            action={
              <Link href={HELP} className={buttonClasses()}>
                {t("Alle Themen")}
              </Link>
            }
          />
        )}
      </PageShell>
    );
  }
  return (
    <PageShell
      title={t(topic.title)}
      intro={t(topic.short)}
      action={
        <Link href={HELP} className={buttonClasses("quiet")}>
          {t("Alle Themen")}
        </Link>
      }
    >
      <div className="flex max-w-3xl flex-col gap-4">
        {partsOf(topic, isOn).map(({ title, steps, text }) => (
          <Card key={title} title={t(title)}>
            {steps && (
              <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm text-gray-900">
                {steps.map((step) => (
                  <li key={step} className="ps-1">
                    {t(step)}
                  </li>
                ))}
              </ol>
            )}
            {text && (
              <div
                className={`flex max-w-prose flex-col gap-2 text-sm text-gray-900 ${steps ? "mt-3" : ""}`}
              >
                {text.map((sentence) => (
                  <p key={sentence}>{t(sentence)}</p>
                ))}
              </div>
            )}
          </Card>
        ))}
        <ShowTopic pages={topic.pages} />
        {canAsk && (
          <p className="text-sm text-gray-600">
            {t("Nicht gefunden, was Sie brauchen?")}{" "}
            <Link href={`${HELP}/frage`} className={linkClasses}>
              {t("SYNERGIE fragen")}
            </Link>
          </p>
        )}
      </div>
    </PageShell>
  );
};

export default HelpTopicPage;

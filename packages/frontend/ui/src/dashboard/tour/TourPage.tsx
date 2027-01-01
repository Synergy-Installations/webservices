"use client";

import { CheckCircle2, Circle, Play, RotateCcw } from "lucide-react";
import { useState } from "react";
import {
  useGetTourQuery,
  useResetTourSampleMutation,
} from "@com.synergy/frontend-backend-dashboard/api/tour";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText, QueryState } from "../offers/fields";
import { settingsProblem } from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { useT } from "../shared/language/useT";
import { useTour } from "./context";
import { chaptersOf, goOn, progressText } from "./progress";

/** The invented project as it was in the beginning. */
const SampleCard = () => {
  const t = useT();
  const [reset, { isLoading, isSuccess }] = useResetTourSampleMutation();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Card title={t("Beispielprojekt")}>
      <p className="max-w-prose text-sm text-gray-700">
        {t(
          "Darin probieren Sie alles aus. Es zählt nirgends mit und schickt nichts hinaus. Ist es durcheinander, stellen Sie es wieder her."
        )}
      </p>
      <div className="mt-3">
        <ActionButton
          icon={RotateCcw}
          isBusy={isLoading}
          onClick={async () => {
            setProblem(null);
            const result = await reset();
            if ("error" in result) {
              setProblem(
                settingsProblem(
                  result.error,
                  "Das hat nicht geklappt. Bitte gleich noch einmal versuchen."
                ).message
              );
            }
          }}
        >
          {t("Beispielprojekt neu anlegen")}
        </ActionButton>
      </div>
      <p role="status" className="mt-2 text-sm text-green-800 empty:hidden">
        {isSuccess && !problem && t("Es ist wieder wie am Anfang.")}
      </p>
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
    </Card>
  );
};

/** /dashboard/hilfe/rundgang: all chapters, one by one or from the start. */
export const TourPage = () => {
  const t = useT();
  const isOn = useFeatures().isOn("tour");
  const query = useGetTourQuery(undefined, { skip: !isOn });
  const { tour, act, isBusy, isRunning, problem } = useTour();
  const action = (
    <Link href="/dashboard/hilfe" className={buttonClasses("quiet")}>
      {t("Alle Themen")}
    </Link>
  );
  if (!isOn || (tour && !tour.chapters.length)) {
    return (
      <PageShell title={t("Rundgang")} action={action}>
        <EmptyState title={t("Hier gibt es gerade keinen Rundgang.")}>
          {t("Vielleicht ist er ausgeschaltet.")}
        </EmptyState>
      </PageShell>
    );
  }
  if (!tour) {
    return (
      <PageShell title={t("Rundgang")} action={action}>
        <QueryState
          query={query}
          failed={t("Der Rundgang konnte nicht geladen werden.")}
        />
      </PageShell>
    );
  }
  const next = goOn(tour.state);
  const isInOffice =
    tour.viewer.kind === "admin" || tour.viewer.kind === "office";
  return (
    <PageShell
      title={t("Rundgang")}
      intro={t(
        "Sie lernen das Dashboard kennen, indem Sie es benutzen. Jedes Kapitel dauert ein bis zwei Minuten."
      )}
      action={action}
    >
      <div className="flex max-w-3xl flex-col gap-4">
        <Card title={t(progressText(tour))}>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="primary"
              icon={Play}
              isBusy={isBusy}
              disabled={isRunning}
              onClick={() => void act({ do: next.do })}
            >
              {t(next.label)}
            </ActionButton>
            {next.do === "resume" && !isRunning && (
              <ActionButton
                isBusy={isBusy}
                onClick={() => void act({ do: "start" })}
              >
                {t("Von vorn beginnen")}
              </ActionButton>
            )}
          </div>
          <ProblemText className="mt-2">{t(problem)}</ProblemText>
          <ul className="-mx-2 mt-4 divide-y divide-gray-100 border-t border-gray-100">
            {chaptersOf(tour).map((chapter) => {
              const isDone = tour.state.done.includes(chapter.key);
              return (
                <li
                  key={chapter.key}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2"
                >
                  {isDone ? (
                    <CheckCircle2
                      className="h-5 w-5 shrink-0 text-green-700"
                      aria-label={t("Gesehen:")}
                    />
                  ) : (
                    <Circle
                      className="h-5 w-5 shrink-0 text-gray-400"
                      aria-label={t("Noch nicht gesehen:")}
                    />
                  )}
                  <div className="min-w-0 flex-1 text-sm">
                    <h3 className="font-medium text-gray-900">
                      {t(chapter.title)}
                      {tour.news.includes(chapter.key) && (
                        <span className="ms-2 rounded-full bg-cyan-700 px-2 py-0.5 text-xs font-semibold text-white">
                          {t("Neu")}
                        </span>
                      )}
                    </h3>
                    <p className="text-gray-600">{t(chapter.short)}</p>
                  </div>
                  <ActionButton
                    variant="quiet"
                    disabled={isBusy || isRunning}
                    onClick={() =>
                      void act({ do: "chapter", chapter: chapter.key })
                    }
                  >
                    {t("Zeigen")}
                    <span className="sr-only">: {t(chapter.title)}</span>
                  </ActionButton>
                </li>
              );
            })}
          </ul>
        </Card>
        {isInOffice && tour.project && <SampleCard />}
      </div>
    </PageShell>
  );
};

export default TourPage;

"use client";

import { Hourglass, Send } from "lucide-react";
import { useState } from "react";
import {
  useGetWaitingProjectsQuery,
  useRemindProjectsMutation,
} from "@com.synergy/frontend-backend-dashboard/api/requests";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { WaitingProject } from "@com.synergy/frontend-backend-dashboard/requests/overview";
import { REQUEST_TO } from "@com.synergy/frontend-backend-dashboard/requests/request";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { checkClasses } from "../builder/formClasses";
import { ActionButton, ProblemText, QueryState } from "../offers/fields";
import { answerText } from "../orders/answerText";
import { ConfirmRow } from "../orders/ConfirmRow";
import { FeatureGate } from "../platform/FeatureGate";
import { linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";

const Project = ({
  project,
  isPicked,
  onPick,
}: {
  project: WaitingProject;
  isPicked: boolean;
  onPick: (isPicked: boolean) => void;
}) => {
  const t = useT();
  const { submitId, name, count, missing, days, mayRemind } = project;
  return (
    <li className="flex items-start gap-3 p-3 sm:p-4">
      <label className="flex h-11 w-8 shrink-0 cursor-pointer items-center justify-center">
        <input
          type="checkbox"
          checked={isPicked}
          disabled={!mayRemind}
          aria-label={t(`${name} auswählen`)}
          onChange={({ target }) => onPick(target.checked)}
          className={checkClasses}
        />
      </label>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <Link
            href={`/dashboard/submits/${submitId}`}
            className={`inline-flex min-h-[44px] min-w-0 items-center break-words ${linkClasses}`}
          >
            {name}
          </Link>
          <span className="text-sm text-gray-600">
            {t(`${count.there} von ${count.all} da`)}
            {missing.length > 0 &&
              ` · ${t(days === 1 ? "seit 1 Tag" : days ? `seit ${days} Tagen` : "seit heute")}`}
          </span>
        </div>
        <ul className="space-y-1 text-sm text-gray-900">
          {missing.map((entry) => (
            <li key={entry._id} className="break-words">
              {entry.title}
              <span
                className={entry.isLate ? "text-amber-900" : "text-gray-600"}
              >
                {entry.to !== "customer" && ` · ${t(REQUEST_TO[entry.to])}`}
                {entry.dueDate && ` · ${t(`bis ${formatDay(entry.dueDate)}`)}`}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
          {project.isLate && (
            <StatusBadge tone="warning">{t("Überfällig")}</StatusBadge>
          )}
          {project.toCheck > 0 && (
            <StatusBadge tone="info">
              {t(`${project.toCheck} zum Ansehen`)}
            </StatusBadge>
          )}
          {project.isGivenUp && (
            <StatusBadge tone="warning">{t("Bitte nachfragen")}</StatusBadge>
          )}
        </div>
      </div>
    </li>
  );
};

const Waiting = () => {
  const t = useT();
  const query = useGetWaitingProjectsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const [remind, { isLoading }] = useRemindProjectsMutation();
  const [picked, setPicked] = useState<string[]>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const projects = query.data?.data.projects;
  if (!projects) {
    return (
      <QueryState
        query={query}
        failed={t("Die Liste konnte nicht geladen werden.")}
      />
    );
  }
  const can = projects.filter(({ mayRemind }) => mayRemind);
  // Somebody else may have reminded meanwhile.
  const chosen = can.filter(({ submitId }) => picked.includes(submitId));
  const submit = async () => {
    setProblem(null);
    const result = await remind(chosen.map(({ submitId }) => submitId));
    setIsAsking(false);
    if ("error" in result) {
      setProblem(answerText(result.error));
      return;
    }
    const data = result.data?.data;
    setPicked([]);
    setTold(
      data?.failed
        ? "Erinnert. Nicht jede E-Mail kam an, bitte dort selbst nachfragen."
        : data?.projects
          ? "Die Erinnerungen sind unterwegs."
          : "Heute wurde dort schon erinnert."
    );
  };
  return (
    <>
      <p role="status" className="mb-3 text-sm text-green-800 empty:hidden">
        {told && t(told)}
      </p>
      <ProblemText className="mb-3">{problem && t(problem)}</ProblemText>
      {can.length > 0 && (
        <div className="mb-3">
          {isAsking ? (
            <ConfirmRow
              question={t(
                chosen.length === 1
                  ? "Bei einem Projekt an alles Offene erinnern?"
                  : `Bei ${chosen.length} Projekten an alles Offene erinnern?`
              )}
              yes={t("Erinnern")}
              isBusy={isLoading}
              onYes={() => void submit()}
              onNo={() => setIsAsking(false)}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <ActionButton
                variant="primary"
                icon={Send}
                disabled={!chosen.length}
                onClick={() => {
                  setTold(null);
                  setIsAsking(true);
                }}
              >
                {t(chosen.length ? `Erinnern (${chosen.length})` : "Erinnern")}
              </ActionButton>
              <ActionButton
                variant="quiet"
                onClick={() =>
                  setPicked(
                    chosen.length === can.length
                      ? []
                      : can.map(({ submitId }) => submitId)
                  )
                }
              >
                {t(
                  chosen.length === can.length
                    ? "Keine auswählen"
                    : "Alle auswählen"
                )}
              </ActionButton>
            </div>
          )}
        </div>
      )}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        {projects.length ? (
          <ul className="divide-y divide-gray-100">
            {projects.map((project) => (
              <Project
                key={project.submitId}
                project={project}
                isPicked={chosen.includes(project)}
                onPick={(isPicked) =>
                  setPicked(
                    isPicked
                      ? [...picked, project.submitId]
                      : picked.filter((id) => id !== project.submitId)
                  )
                }
              />
            ))}
          </ul>
        ) : (
          <EmptyState icon={Hourglass} title={t("Wir warten auf niemanden")} />
        )}
      </div>
    </>
  );
};

/** „Warten auf Kunden“: where something is missing, and for how long. */
export const WaitingPage = () => {
  const t = useT();
  const { canSearchUsers } = useAccess();
  return (
    <PageShell title={t("Warten auf Kunden")}>
      <FeatureGate feature="customerRequests" allowed={canSearchUsers}>
        <Waiting />
      </FeatureGate>
    </PageShell>
  );
};

export default WaitingPage;

"use client";

import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ArrowRight, Users } from "lucide-react";
import { useGetApplicationsQuery } from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { timeAgo } from "../../accessRequests/accessRequestDisplay";
import { useT } from "../../shared/language/useT";

const SHOWN = 3;

/**
 * Open applications of Montageteams on the overview, for montage admins
 * only (render it only for them): how many wait, the newest ones, and the
 * way to "Teams & Anträge". Shows nothing when none wait.
 */
export const TeamApplicationsCard = ({
  className = "",
}: {
  className?: string;
}) => {
  const t = useT();
  const { data } = useGetApplicationsQuery({ status: "pending" });
  const applications = data?.data ?? [];
  if (!applications.length) return null;
  const now = new Date();

  return (
    <section
      aria-labelledby="team-applications-title"
      className={`rounded-2xl border border-synergy-light-grey bg-white p-4 shadow-sm ${className}`}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <Users className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h2
            id="team-applications-title"
            className="text-base font-semibold text-gray-900"
          >
            {t("Montageteam-Anträge")}
          </h2>
          <p className="text-xs text-gray-600">
            {t(
              applications.length === 1
                ? "1 Antrag wartet auf Prüfung."
                : `${applications.length} Anträge warten auf Prüfung.`
            )}
          </p>
        </div>
        <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-sm font-semibold text-white">
          {applications.length}
        </span>
      </div>
      <ul className="mt-3 divide-y divide-synergy-light-grey text-sm">
        {applications.slice(0, SHOWN).map((application) => (
          <li
            key={application._id}
            className="flex items-baseline justify-between gap-2 py-1.5"
          >
            <span className="truncate font-medium text-gray-800">
              {application.companyName}
            </span>
            <span className="shrink-0 text-xs text-gray-500">
              {t(timeAgo(application.createdAt, now))}
            </span>
          </li>
        ))}
      </ul>
      <Link
        href="/dashboard/montagekalender/verwaltung"
        className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-cyan-700 hover:underline"
      >
        {t("Anträge prüfen")}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </section>
  );
};

export default TeamApplicationsCard;

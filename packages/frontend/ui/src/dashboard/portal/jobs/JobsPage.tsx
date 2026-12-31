"use client";

import { Hammer } from "lucide-react";
import { useGetJobsQuery } from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Hint, QueryState } from "../../offers/fields";
import { buttonClasses } from "../../shared/page/classes";
import { EmptyState } from "../../shared/page/EmptyState";
import { PageShell } from "../../shared/page/PageShell";
import { JobCard } from "./JobCard";
import { JobsCalendar } from "./JobsCalendar";

/** „Aufträge“: what this company does in projects of others. */
export const JobsPage = () => {
  const query = useGetJobsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { isOn } = useFeatures();
  const { jobs = [], people = [], needsCompany } = query.data?.data ?? {};
  const groups = [
    {
      title: "Wartet auf Ihre Antwort",
      jobs: jobs.filter(({ state }) => state === "offered"),
    },
    { title: "Läuft", jobs: jobs.filter(({ state }) => state === "accepted") },
    {
      title: "Vorbei",
      jobs: jobs.filter(({ state }) => ["declined", "ended"].includes(state)),
    },
  ].filter((group) => group.jobs.length);

  return (
    <PageShell
      title="Aufträge"
      intro="Arbeiten für andere Firmen. Ihre eigenen Projekte stehen bei „Alle Anfragen“."
    >
      {!query.data ? (
        <QueryState
          query={query}
          failed="Die Aufträge konnten nicht geladen werden."
        />
      ) : (
        <div className="space-y-6">
          {needsCompany && jobs.length > 0 && (
            <Hint title="Legen Sie zuerst Ihre Firma an">
              <p>Danach können Sie annehmen. Für Aufträge kostet das nichts.</p>
              {isOn("companySignUp") && (
                <Link
                  href="/dashboard/firma-anlegen"
                  className={buttonClasses("primary", "mt-3")}
                >
                  Eigene Firma anlegen
                </Link>
              )}
            </Hint>
          )}
          {!groups.length && (
            <EmptyState icon={Hammer} title="Noch keine Aufträge">
              Wenn eine Firma Ihnen einen Auftrag anbietet, steht er hier.
            </EmptyState>
          )}
          {groups.map((group) => (
            <section key={group.title}>
              <h2 className="mb-2 text-lg font-semibold text-gray-900">
                {group.title}
              </h2>
              <div className="space-y-3">
                {group.jobs.map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    people={people}
                    isReadOnly={needsCompany}
                  />
                ))}
              </div>
            </section>
          ))}
          {!needsCompany && <JobsCalendar />}
        </div>
      )}
    </PageShell>
  );
};

export default JobsPage;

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
import { useT } from "../../shared/language/useT";

/** „Aufträge“: what this company does in projects of others. */
export const JobsPage = () => {
  const t = useT();
  const query = useGetJobsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { isOn } = useFeatures();
  const { jobs = [], people = [], needsCompany } = query.data?.data ?? {};
  const groups = [
    {
      title: t("Wartet auf Ihre Antwort"),
      jobs: jobs.filter(({ state }) => state === "offered"),
    },
    {
      title: t("Läuft"),
      jobs: jobs.filter(({ state }) => state === "accepted"),
    },
    {
      title: t("Vorbei"),
      jobs: jobs.filter(({ state }) => ["declined", "ended"].includes(state)),
    },
  ].filter((group) => group.jobs.length);

  return (
    <PageShell
      title={t("Aufträge")}
      intro={t(
        "Arbeiten für andere Firmen. Ihre eigenen Projekte stehen bei „Alle Anfragen“."
      )}
    >
      {!query.data ? (
        <QueryState
          query={query}
          failed={t("Die Aufträge konnten nicht geladen werden.")}
        />
      ) : (
        <div className="space-y-6">
          {needsCompany && jobs.length > 0 && (
            <Hint title={t("Legen Sie zuerst Ihre Firma an")}>
              <p>
                {t(
                  "Danach können Sie annehmen. Für Aufträge kostet das nichts."
                )}
              </p>
              {isOn("companySignUp") && (
                <Link
                  href="/dashboard/firma-anlegen"
                  className={buttonClasses("primary", "mt-3")}
                >
                  {t("Eigene Firma anlegen")}
                </Link>
              )}
            </Hint>
          )}
          {!groups.length && (
            <EmptyState icon={Hammer} title={t("Noch keine Aufträge")}>
              {t(
                "Wenn eine Firma Ihnen einen Auftrag anbietet, steht er hier."
              )}
            </EmptyState>
          )}
          {groups.map((group) => (
            <section key={group.title}>
              <h2 className="mb-2 text-lg font-semibold text-gray-900">
                {t(group.title)}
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

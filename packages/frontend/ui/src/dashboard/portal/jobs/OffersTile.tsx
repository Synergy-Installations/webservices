"use client";

import { Hammer } from "lucide-react";
import { useGetJobsQuery } from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import { periodText } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Card } from "../../shared/page/Card";
import { focusRing } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/** Offers of other companies that wait for an answer; nothing without any. */
export const OffersTile = ({ className = "" }: { className?: string }) => {
  const t = useT();
  const { data } = useGetJobsQuery();
  const offers = (data?.data.jobs ?? []).filter(
    ({ state }) => state === "offered"
  );
  if (!offers.length) return null;
  return (
    <Card title={t("Angebotene Aufträge")} icon={Hammer} className={className}>
      <ul className="-mx-2">
        {offers.map((job) => (
          <li key={job.id}>
            <Link
              href="/dashboard/auftraege"
              className={`block rounded-lg px-2 py-2 text-sm hover:bg-gray-50 ${focusRing}`}
            >
              <span className="block font-medium text-gray-900">
                {job.scope}
              </span>
              <span className="block text-gray-600">
                {job.owner.name} · {t(periodText(job))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
};

export default OffersTile;

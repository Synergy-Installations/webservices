"use client";

import { FEATURE_GROUPS } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { useGetFeatureSettingsQuery } from "@com.synergy/frontend-backend-dashboard/api/settings";
import { FeatureGroupCard } from "./FeatureGroupCard";
import { SettingsLoading } from "./SettingsLoading";

/** „Funktionen“: what the platform can do, group by group. */
export const FeatureSettings = () => {
  const query = useGetFeatureSettingsQuery();
  const states = query.data?.data;
  if (!states) return <SettingsLoading query={query} />;
  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-gray-600">
        Hier schalten Sie Funktionen ein und aus. Beim Ausschalten geht nichts
        verloren. Nach dem Speichern gilt es für alle, spätestens nach einer
        halben Minute.
      </p>
      <div className="flex flex-col gap-4">
        {FEATURE_GROUPS.map((group) => (
          <FeatureGroupCard key={group.key} group={group} states={states} />
        ))}
      </div>
    </>
  );
};

export default FeatureSettings;

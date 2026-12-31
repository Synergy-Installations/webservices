"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetFeatureSettingsQuery } from "@com.synergy/frontend-backend-dashboard/api/settings";
import { featureGroupsOf } from "./featureDraft";
import { FeatureGroupCard } from "./FeatureGroupCard";
import { SettingsLoading } from "./SettingsLoading";
import { useT } from "../shared/language/useT";

/** „Funktionen“: what the platform can do, group by group. */
export const FeatureSettings = () => {
  const t = useT();
  const query = useGetFeatureSettingsQuery();
  const states = query.data?.data;
  const { me } = useAccess();
  if (!states || !me) return <SettingsLoading query={query} />;
  const groups = featureGroupsOf(me.company.id);
  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-gray-600">
        {t(
          "Beim Ausschalten geht nichts verloren. Nach dem Speichern gilt es für alle, spätestens nach einer halben Minute."
        )}
      </p>
      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <FeatureGroupCard key={group.key} group={group} states={states} />
        ))}
      </div>
    </>
  );
};

export default FeatureSettings;

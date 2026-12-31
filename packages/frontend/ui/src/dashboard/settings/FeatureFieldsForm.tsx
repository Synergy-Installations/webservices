"use client";

import { useGetFeatureSettingsQuery } from "@com.synergy/frontend-backend-dashboard/api/settings";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { featureGroupsOf } from "./featureDraft";
import { FeatureGroupCard } from "./FeatureGroupCard";
import { SettingsLoading } from "./SettingsLoading";

/** The values of one function on a page of their own; the same as there. */
export const FeatureFieldsForm = ({ feature }: { feature: FeatureKey }) => {
  const query = useGetFeatureSettingsQuery();
  const states = query.data?.data;
  const { me } = useAccess();
  if (!states || !me) return <SettingsLoading query={query} />;
  const group = featureGroupsOf(me.company.id).find(({ features }) =>
    features.includes(feature)
  );
  return group ? (
    <FeatureGroupCard group={group} states={states} only={feature} />
  ) : null;
};

export default FeatureFieldsForm;

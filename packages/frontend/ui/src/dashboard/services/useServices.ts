import { useGetServicesQuery } from "@com.synergy/frontend-backend-dashboard/api/services";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import type { ServiceSummary } from "@com.synergy/frontend-backend-dashboard/services/summary";

const NONE: ServiceSummary[] = [];

/** What the company offers; none while switched off. Only for the office. */
export function useServices({ skip = false } = {}): ServiceSummary[] {
  const { isOn } = useFeatures();
  const { data } = useGetServicesQuery(undefined, {
    skip: skip || !isOn("services"),
  });
  return data?.data ?? NONE;
}

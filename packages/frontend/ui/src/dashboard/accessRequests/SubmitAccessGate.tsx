"use client";

import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { isCompanyRefusal } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { ProjectCompanyGate } from "../companies/ProjectCompanyGate";
import { AccessRequestPanel } from "./AccessRequestPanel";

/**
 * Wraps every page of a project (…/dashboard/submits/[id]/…). If the
 * logged-in user may not open the project (403), the pages give way to
 * "Zugriff beantragen" instead of showing errors in every part. The pages
 * share the project request with this gate (same cache entry).
 */
export const SubmitAccessGate = ({
  submitId,
  children,
}: {
  submitId: string;
  children: React.ReactNode;
}) => {
  const { data, error, refetch } = useGetSubmitQuery(submitId);
  // The company is read-only or closed: asking for access would not help.
  // The page says it itself.
  const status = isCompanyRefusal(error)
    ? null
    : (error as { status?: unknown } | undefined)?.status;
  if (status === 403) {
    return <AccessRequestPanel submitId={submitId} onAccess={refetch} />;
  }
  return (
    <ProjectCompanyGate submitId={submitId} companyId={data?.data.company?.id}>
      {children}
    </ProjectCompanyGate>
  );
};

export default SubmitAccessGate;

"use client";

import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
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
  const { error, refetch } = useGetSubmitQuery(submitId);
  const status = (error as { status?: unknown } | undefined)?.status;
  if (status === 403) {
    return <AccessRequestPanel submitId={submitId} onAccess={refetch} />;
  }
  return <>{children}</>;
};

export default SubmitAccessGate;

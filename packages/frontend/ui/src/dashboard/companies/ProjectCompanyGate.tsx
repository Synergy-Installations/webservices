"use client";

import {
  OtherCompanyProject,
  useGetMeQuery,
} from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  chosenCompany,
  rememberCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import { useEffect } from "react";

/**
 * The pages of a project work with the rights and functions of the company it
 * belongs to:
 *
 * - somebody who belongs to that company works there from now on, as if they
 *   had switched themselves (they came through a link);
 * - everybody else stays where they are and is a guest in the project.
 */
export const ProjectCompanyGate = ({
  submitId,
  companyId,
  children,
}: {
  submitId: string;
  /** Unknown as long as the project loads. */
  companyId: string | undefined;
  children: React.ReactNode;
}) => {
  const me = useGetMeQuery().data?.data;
  const isElsewhere =
    !!companyId && !!me?.company && companyId !== me.company.id;
  const belongsThere =
    isElsewhere &&
    me.mayChooseCompany &&
    me.companies.some((company) => company.id === companyId);

  useEffect(() => {
    if (!belongsThere || !companyId) return;
    // Already said and the server decided otherwise, or the browser keeps
    // nothing: loading again would never end.
    if (chosenCompany() === companyId) return;
    if (rememberCompany(companyId)) window.location.reload();
  }, [belongsThere, companyId]);

  return (
    <OtherCompanyProject.Provider value={isElsewhere ? submitId : null}>
      {children}
    </OtherCompanyProject.Provider>
  );
};

"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  companyInLink,
  linkedCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyLink";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { openCompany } from "./openCompany";

const Choose = () => {
  const { me } = useAccess();
  const search = useSearchParams()?.toString();
  useEffect(() => {
    if (!me) return;
    const { pathname, hash } = window.location;
    const { company: wanted, path } = companyInLink(
      `${pathname}${window.location.search}${hash}`
    );
    if (!wanted) return;
    const company = linkedCompany(wanted, me.companies);
    if (me.mayChooseCompany && company && company.id !== me.company.id) {
      openCompany(company.id, path);
    } else {
      window.history.replaceState(window.history.state, "", path);
    }
  }, [me, search]);
  return null;
};

/** Works in the company a link is about, see platform/companyLink.ts. */
export const LinkedCompany = () => (
  <Suspense fallback={null}>
    <Choose />
  </Suspense>
);

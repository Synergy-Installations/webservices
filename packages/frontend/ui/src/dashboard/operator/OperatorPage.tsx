"use client";

import { SectionPages } from "../shared/sections/SectionPages";
import { OPERATOR_SECTIONS } from "./sections";
import { useT } from "../shared/language/useT";

/** „Betreiber“: looking after the platform, for the admins of SYNERGIE. */
export const OperatorPage = ({ children }: { children?: React.ReactNode }) => {
  const t = useT();
  return (
    <SectionPages
      title={t("Betreiber")}
      base="/dashboard/betreiber"
      sections={OPERATOR_SECTIONS}
      nobody={t("Hier gibt es für Sie nichts zu tun.")}
    >
      {children}
    </SectionPages>
  );
};

export default OperatorPage;

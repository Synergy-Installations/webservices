"use client";

import { SectionPages } from "../shared/sections/SectionPages";
import { OPERATOR_SECTIONS } from "./sections";

/** „Betreiber“: looking after the platform, for the admins of SYNERGIE. */
export const OperatorPage = ({ children }: { children?: React.ReactNode }) => (
  <SectionPages
    title="Betreiber"
    base="/dashboard/betreiber"
    sections={OPERATOR_SECTIONS}
    nobody="Hier gibt es für Sie nichts zu tun."
  >
    {children}
  </SectionPages>
);

export default OperatorPage;

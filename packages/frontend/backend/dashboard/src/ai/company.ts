/** Who asks Claude: every company under its own name. Pure. */
import type { CompanyIdentity } from "../platform/companyIdentity";

export type AskingCompany = Pick<
  CompanyIdentity,
  "isOperator" | "name" | "shortName"
>;

/** „Du hilfst dem Büro …“ */
export const officeOf = ({ isOperator, name }: AskingCompany): string =>
  isOperator
    ? "der Synergie Montagen Riegler GmbH, einer Firma für Photovoltaik-Montagen in Österreich"
    : `der Firma „${name}“ in Österreich`;

import type { ListedCompany } from "@com.synergy/frontend-backend-dashboard/api/companies";
import { STATE_NAMES } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { dayText } from "../../billing/texts";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { STATE_TONES } from "./companyDisplay";

/** Where a company stands: what waits for the operator goes first. */
export const CompanyBadge = ({
  company,
}: {
  company: Pick<
    ListedCompany,
    "state" | "awaitsRelease" | "deleteFrom" | "deletedAt"
  >;
}) => {
  const { state, awaitsRelease, deleteFrom, deletedAt } = company;
  if (deletedAt) return <StatusBadge tone="neutral">Gelöscht</StatusBadge>;
  if (deleteFrom) {
    return (
      <StatusBadge tone="warning">
        {new Date(deleteFrom) <= new Date()
          ? "Möchte gelöscht werden"
          : `Schließt am ${dayText(deleteFrom)}`}
      </StatusBadge>
    );
  }
  return awaitsRelease ? (
    <StatusBadge tone="warning">Wartet auf Freigabe</StatusBadge>
  ) : (
    <StatusBadge tone={STATE_TONES[state]}>{STATE_NAMES[state]}</StatusBadge>
  );
};

export default CompanyBadge;

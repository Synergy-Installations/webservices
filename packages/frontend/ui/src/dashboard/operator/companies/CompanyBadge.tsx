import type { ListedCompany } from "@com.synergy/frontend-backend-dashboard/api/companies";
import { STATE_NAMES } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { dayText } from "../../billing/texts";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { STATE_TONES } from "./companyDisplay";
import { useT } from "../../shared/language/useT";

/** Where a company stands: what waits for the operator goes first. */
export const CompanyBadge = ({
  company,
}: {
  company: Pick<
    ListedCompany,
    "state" | "awaitsRelease" | "deleteFrom" | "deletedAt"
  >;
}) => {
  const t = useT();
  const { state, awaitsRelease, deleteFrom, deletedAt } = company;
  if (deletedAt)
    return <StatusBadge tone="neutral">{t("Gelöscht")}</StatusBadge>;
  if (deleteFrom) {
    return (
      <StatusBadge tone="warning">
        {t(
          new Date(deleteFrom) <= new Date()
            ? "Möchte gelöscht werden"
            : `Schließt am ${dayText(deleteFrom)}`
        )}
      </StatusBadge>
    );
  }
  return awaitsRelease ? (
    <StatusBadge tone="warning">{t("Wartet auf Freigabe")}</StatusBadge>
  ) : (
    <StatusBadge tone={STATE_TONES[state]}>{t(STATE_NAMES[state])}</StatusBadge>
  );
};

export default CompanyBadge;

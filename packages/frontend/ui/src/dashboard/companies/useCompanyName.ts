import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";

/**
 * The company as it stands in sentences: „Das Team von …“. In a project it
 * is the one the project belongs to. SYNERGIE keeps its short name.
 */
export const companyLabel = (
  company: { id: string; name: string } | null | undefined,
  operator = "SYNERGIE"
): string => (company && !isOperatorId(company.id) ? company.name : operator);

export const useCompanyName = (operator?: string): string =>
  companyLabel(useAccess().me?.company, operator);

/**
 * Is this page about SYNERGIE? Also true for its customers, unlike
 * `isOperator`, and as long as nobody knows.
 */
export function useIsAtOperator(): boolean {
  const { me } = useAccess();
  return !me || isOperatorId(me.company.id);
}

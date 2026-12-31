import { rememberCompany } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";

/**
 * Works in this company from now on. The page is loaded again, so that
 * nothing of the company before stays on the screen.
 */
export function openCompany(companyId: string, path?: string): void {
  rememberCompany(companyId);
  if (path) window.location.assign(path);
  else window.location.reload();
}

/**
 * Whose file is it? Each company but the operator has its own folder, right
 * below the two that hold customer data, so that every rule for these two
 * (submitFiles.ts, the storage itself) holds for it as well:
 *
 *   user-upload/dashboard/<Anfrage>/…              operator, as always
 *   user-upload/firma/<company>/dashboard/<Anfrage>/…
 *   funnel-uploads/firma/<company>/<session>/…
 *
 * Pure, for the browser and the server.
 */
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";

/** Too short for a session of the questionnaire, and no area has this name. */
const COMPANY_FOLDER = "firma";

const isCompanyId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9]{1,64}$/.test(value);

/** „user-upload/“ or „user-upload/firma/<company>/“. */
export function companyRoot(
  root: "user-upload" | "funnel-uploads",
  companyId: string
): string {
  if (isOperatorId(companyId)) return `${root}/`;
  if (!isCompanyId(companyId)) {
    throw new Error("Not a company id.");
  }
  return `${root}/${COMPANY_FOLDER}/${companyId}/`;
}

/**
 * The company a path belongs to, and the path as the operator would have it.
 * Null if it names no company although it should.
 */
export function splitCompany(
  path: string
): { companyId: string; path: string } | null {
  const parts = path.replace(/^\/+/, "").split("/");
  if (parts[1] !== COMPANY_FOLDER) {
    return { companyId: OPERATOR_ID, path: parts.join("/") };
  }
  const [root, , companyId, ...rest] = parts;
  if (!isCompanyId(companyId) || !rest.length) return null;
  // Its files are in the plain folders: two paths for one place would only
  // confuse the checks.
  if (isOperatorId(companyId)) return null;
  return { companyId, path: [root, ...rest].join("/") };
}

export const isFileOfCompany = (path: string, companyId: string): boolean =>
  splitCompany(path)?.companyId === companyId;

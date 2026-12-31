/**
 * The address of the questionnaires of a company: `/f/<company>/<slug>`,
 * where `<company>` is its slug. Server only.
 */
import {
  companyOfHost,
  findCompany,
  findCompanyDetails,
} from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { companyIdentity, OPERATOR_ORIGIN } from "../platform/companyIdentity";
import { slugHost } from "../companies/addressRules";
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";

/** The operator has no slug of its own; no other company can take this one. */
const OPERATOR_NAME = "synergie";

/**
 * Whose questionnaires are under this name. Grants nothing: it only says
 * where somebody is, and only what is published opens there.
 */
export async function companyOfForms(name: string): Promise<string | null> {
  if (name === OPERATOR_NAME) return OPERATOR_ID;
  if (!/^[a-z0-9-]{1,64}$/i.test(name)) return null;
  return (
    (await companyOfHost(slugHost(name))) ??
    // A company without a slug is known by its id.
    (/^[a-f0-9]{24}$/i.test(name)
      ? ((await findCompany(name))?.id ?? null)
      : null)
  );
}

/**
 * The same for a request: under the address of a company only its own. Null
 * for everything else.
 */
export async function companyOfFormPath(
  name: string,
  host: string | null | undefined
): Promise<string | null> {
  const [companyId, ofHost] = await Promise.all([
    companyOfForms(name),
    companyOfHost(host),
  ]);
  return !companyId || (ofHost && ofHost !== companyId) ? null : companyId;
}

/** The name of the company of the frame in these addresses. */
export async function companyInForms(): Promise<string> {
  const companyId = currentCompanyId();
  if (isOperatorId(companyId)) return OPERATOR_NAME;
  return (await findCompanyDetails(companyId))?.slug ?? companyId;
}

export interface FormOrigins {
  /** For the link: the own address of the company, if it has one. */
  link: string;
  /**
   * For embedding always the website: nobody sees this address, and files can
   * be uploaded from there without anything to set up.
   */
  embed: string;
}

/** While developing everything stays on this computer. */
export async function formOrigins(requestOrigin: string): Promise<FormOrigins> {
  if (new URL(requestOrigin).hostname === "localhost") {
    return { link: requestOrigin, embed: requestOrigin };
  }
  const { ownOrigin } = await companyIdentity();
  return { link: ownOrigin ?? OPERATOR_ORIGIN, embed: OPERATOR_ORIGIN };
}

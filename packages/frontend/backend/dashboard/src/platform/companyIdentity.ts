/**
 * How the company of the frame shows itself to others: name, mailbox of the
 * office, sender of its mails and the address of its dashboard. Every mail
 * and link takes it from here, so that no company ever writes, or gets, mail
 * as another one. Server only.
 */
import User from "../db/models/user";
import { ADMIN_RIGHTS } from "../auth/access";
import { DEFAULT_COMPANY_EMAIL } from "../submits/defaultMembers";
import { companyOrigin } from "../companies/addressRules";
import { addressSwitches, findCompanyDetails } from "./companies";
import { currentCompanyId } from "./companyContext";
import { isBelow } from "./companyRules";
import { membersWithRights } from "./companyMembers";
import { loadCompany } from "./companyStore";
import { isEmail } from "./inputs";
import { isOperatorId } from "./tenant";

export interface CompanyIdentity {
  isOperator: boolean;
  name: string;
  /** In a sentence: „Das Team von …“, „Montage durch …“. */
  shortName: string;
  /**
   * Where mails for the office go. Null if there is no address yet; never
   * the office of the operator for another company.
   */
  office: string | null;
  /** „From“ of its mails. All go out through the same mailbox. */
  from: string;
  /** Where answers go, if not to the sender. */
  replyTo: string | null;
  /** Own address of the dashboard, e.g. „https://kunden.example.com“. */
  ownOrigin: string | null;
}

/** Website and dashboard of the operator. */
export const OPERATOR_ORIGIN = "https://synergie.cc";

/** The mailbox behind SMTP and Resend; other senders would be refused. */
const MAILBOX = DEFAULT_COMPANY_EMAIL;

const OPERATOR: CompanyIdentity = {
  isOperator: true,
  name: "Synergie Montagen",
  shortName: "Synergie",
  office: MAILBOX,
  from: `"Synergie Montagen" <${MAILBOX}>`,
  replyTo: null,
  ownOrigin: null,
};

/** A name in front of an address: nothing that could end the quotes. */
const senderName = (name: string): string =>
  name
    .replace(/["\\<>\r\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export async function companyIdentity(): Promise<CompanyIdentity> {
  const companyId = currentCompanyId();
  // Without the database: the contact form works whatever happens to it.
  if (isOperatorId(companyId)) return OPERATOR;
  const [company, letterhead, isOn] = await Promise.all([
    findCompanyDetails(companyId),
    loadCompany(),
    addressSwitches(),
  ]);
  if (!company) throw new Error(`No such company: ${companyId}`);
  const name = letterhead.name || company.name;
  const office = letterhead.email || (await firstAdminAddress());
  return {
    isOperator: false,
    name,
    shortName: name,
    office,
    from: `"${senderName(name)}" <${MAILBOX}>`,
    replyTo: office,
    ownOrigin: companyOrigin(company, isOn),
  };
}

/** As long as nobody filled in the „Firmendaten“. */
async function firstAdminAddress(): Promise<string | null> {
  const [admin] = await membersWithRights(ADMIN_RIGHTS);
  if (!admin) return null;
  const user = await User.findById(admin.userId, "emailAddress").lean<{
    emailAddress?: string;
  }>();
  return user?.emailAddress && isEmail(user.emailAddress)
    ? user.emailAddress
    : null;
}

/**
 * Where links in mails lead: the own address of the company, else where the
 * request came from. A project opens under every address; it knows its
 * company itself. While developing, links stay on this computer.
 */
export const linkOrigin = async (requestOrigin: string): Promise<string> =>
  new URL(requestOrigin).hostname === "localhost"
    ? requestOrigin
    : ((await companyIdentity()).ownOrigin ?? requestOrigin);

/**
 * Where the projects of all companies stand together: the website, or this
 * computer while developing (from „holz.localhost“ back to „localhost“).
 */
export function sharedOrigin(requestOrigin: string): string {
  const url = new URL(requestOrigin);
  if (!isBelow(url.hostname, "localhost")) return OPERATOR_ORIGIN;
  url.hostname = "localhost";
  return url.origin;
}

/** Links that have always led to the website, wherever the request came from. */
export const siteOrigin = async (): Promise<string> =>
  (await companyIdentity()).ownOrigin ?? OPERATOR_ORIGIN;

/**
 * The same without a request, for background tasks. DASHBOARD_ORIGIN is for
 * another address than the website, e.g. while trying things out.
 */
export const backgroundOrigin = (): Promise<string> =>
  linkOrigin(process.env.DASHBOARD_ORIGIN?.trim() || OPERATOR_ORIGIN);

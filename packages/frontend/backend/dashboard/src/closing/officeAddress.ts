import { loadCompany } from "../platform/companyStore";
import { DEFAULT_COMPANY_EMAIL } from "../submits/defaultMembers";

/** Who gets the mails for the office. Server only. */
export const officeAddress = async (recipient: string): Promise<string> =>
  recipient.trim() || (await loadCompany()).email || DEFAULT_COMPANY_EMAIL;

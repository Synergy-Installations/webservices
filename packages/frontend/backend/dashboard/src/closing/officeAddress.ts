import { loadCompany } from "../platform/companyStore";
import { companyIdentity } from "../platform/companyIdentity";

/**
 * Who gets the mails for the office: whom the settings page names, else the
 * office of the company. Throws if there is no address at all. Server only.
 */
export async function officeAddress(recipient = ""): Promise<string> {
  const address =
    recipient.trim() ||
    (await loadCompany()).email ||
    (await companyIdentity()).office;
  if (!address) throw new Error("NO_OFFICE_ADDRESS");
  return address;
}

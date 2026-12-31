/**
 * In which language a mail goes to an address: what the person chose, else
 * the language of their company. Everybody else gets German. Server only.
 */
import { emailAddressFilter } from "../../../auth/funnelUser";
import User from "../../../db/models/user";
import { wordsIn } from "../../../language/serverLanguage";
import { inLanguage } from "../../../language/languages";
import {
  currentCompanyId,
  runAsCompany,
} from "../../../platform/companyContext";
import { companyIdentity } from "../../../platform/companyIdentity";
import {
  membershipsOf,
  type StoredUser,
} from "../../../platform/companyMembers";
import { companyLanguage } from "../../../platform/companyStore";
import { isLanguage, type Language } from "../../../portal/personal";
import type { MailContent } from "./invitationMail";

/** Never fails the mail: whatever goes wrong here, it goes out in German. */
export async function languageOfAddress(address: string): Promise<Language> {
  try {
    const user = await User.findOne(
      emailAddressFilter(address),
      "language accessRights montageTeamId roleId"
    ).lean<StoredUser & { language?: unknown }>();
    if (isLanguage(user?.language)) return user.language;
    if (!user) {
      const { office } = await companyIdentity();
      return office?.toLowerCase() === address.toLowerCase()
        ? await companyLanguage()
        : "de";
    }
    const companies = (await membershipsOf(user)).map(
      ({ companyId }) => companyId
    );
    if (!companies.length) return "de";
    const here = currentCompanyId();
    return await runAsCompany(
      companies.includes(here) ? here : companies[0],
      companyLanguage
    );
  } catch (error) {
    console.error("MAIL_LANGUAGE_UNKNOWN", error);
    return "de";
  }
}

/** The mail as this person should get it. */
export async function inTheirLanguage(
  address: string,
  content: MailContent,
  known?: Language
): Promise<MailContent> {
  if (!content.inWords) return content;
  const language = known ?? (await languageOfAddress(address));
  return language === "de"
    ? content
    : content.inWords({
        language,
        t: wordsIn(language),
        link: (url) => inLanguage(url, language),
      });
}

/**
 * In which language somebody is told something, by mail or on the phone: what
 * the person chose, else the language of their company. Everybody else gets
 * German. Server only.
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

const LANGUAGE_FIELDS = "language accessRights montageTeamId roleId";
type Person = StoredUser & { language?: unknown };

async function languageOfPerson(user: Person): Promise<Language> {
  if (isLanguage(user.language)) return user.language;
  const companies = (await membershipsOf(user)).map(
    ({ companyId }) => companyId
  );
  if (!companies.length) return "de";
  const here = currentCompanyId();
  return runAsCompany(
    companies.includes(here) ? here : companies[0],
    companyLanguage
  );
}

/** Whatever goes wrong here, it goes out in German. */
export async function languageOfUser(userId: string): Promise<Language> {
  try {
    const user = await User.findById(userId, LANGUAGE_FIELDS).lean<Person>();
    return user ? await languageOfPerson(user) : "de";
  } catch (error) {
    console.error("LANGUAGE_UNKNOWN", error);
    return "de";
  }
}

/** Never fails the mail, like `languageOfUser`. */
export async function languageOfAddress(address: string): Promise<Language> {
  try {
    const user = await User.findOne(
      emailAddressFilter(address),
      LANGUAGE_FIELDS
    ).lean<Person>();
    if (user) return await languageOfPerson(user);
    const { office } = await companyIdentity();
    return office?.toLowerCase() === address.toLowerCase()
      ? await companyLanguage()
      : "de";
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

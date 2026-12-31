/** Stores logo and colours of the company of the frame. Server only. */
import CompanyModel from "../db/models/company";
import { dbConnect } from "../db/utils/mongodb";
import { clearCompanyCache, findCompanyDetails } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import type { MailLook } from "../helper/api/email/mailLook";
import {
  COMPANY_BASE_DOMAIN,
  OPERATOR_COMPANY,
} from "../platform/companyRules";
import { isOperatorId } from "../platform/tenant";
import type { CheckedLogo } from "./logo";
import { type CompanyColors, type CompanyLook, NO_LOOK } from "./look";
import {
  isLogoForMails,
  LOGO_NAME,
  LOGO_TYPES,
  type LogoExtension,
  logoPath,
} from "./logoAddress";

export async function loadLook(): Promise<CompanyLook> {
  return (await findCompanyDetails(currentCompanyId()))?.look ?? NO_LOOK;
}

/** For mails and PDFs: they go out as before if nobody can say how. */
export async function lookOrStandard(): Promise<CompanyLook> {
  try {
    return await loadLook();
  } catch (error) {
    console.error("COMPANY_LOOK_NOT_LOADED", error);
    return NO_LOOK;
  }
}

/**
 * What a mail needs of it. The logo comes from the website of the operator:
 * it works for everybody, also where the company has no own address.
 */
export async function mailLook(): Promise<MailLook> {
  const { color, accentColor, logo } = await lookOrStandard();
  const path = isLogoForMails(logo) && logoPath(currentCompanyId(), logo);
  return {
    color,
    accentColor,
    logoUrl: path ? `https://${COMPANY_BASE_DOMAIN}${path}` : null,
  };
}

/** The operator has a document only once it changes something about itself. */
async function setFields(fields: Record<string, unknown>): Promise<void> {
  await dbConnect();
  const _id = currentCompanyId();
  await CompanyModel.updateOne(
    { _id },
    {
      $set: fields,
      ...(isOperatorId(_id)
        ? {
            $setOnInsert: {
              name: OPERATOR_COMPANY.name,
              kind: OPERATOR_COMPANY.kind,
              state: OPERATOR_COMPANY.state,
            },
          }
        : {}),
    },
    { upsert: isOperatorId(_id), setDefaultsOnInsert: false }
  );
  clearCompanyCache();
}

/** Returns what was there before, for the Änderungsprotokoll. */
export async function saveColors(next: CompanyColors): Promise<CompanyLook> {
  const before = await loadLook();
  await setFields({
    "look.color": next.color,
    "look.accentColor": next.accentColor,
  });
  return before;
}

/** Null takes the logo away. */
export async function saveLogo(logo: CheckedLogo | null): Promise<CompanyLook> {
  const before = await loadLook();
  await setFields({
    "look.logo": logo?.name ?? "",
    logoFile: logo ? { type: logo.type, bytes: logo.bytes } : null,
  });
  return before;
}

export interface LogoFile {
  type: string;
  bytes: Buffer;
}

/** The database gives bytes back as `Binary`. */
const toBuffer = (bytes: unknown): Buffer =>
  Buffer.isBuffer(bytes)
    ? bytes
    : Buffer.from((bytes as { value: () => Uint8Array }).value());

/**
 * The picture by company and name. Needs no frame and no rights: a logo
 * stands in mails and at the sign-in. Null if it is not the current one.
 */
export async function findLogo(
  companyId: string,
  name: string
): Promise<LogoFile | null> {
  if (!LOGO_NAME.test(name) || !/^[A-Za-z0-9]{1,64}$/.test(companyId)) {
    return null;
  }
  await dbConnect();
  const doc = await CompanyModel.findOne(
    { _id: companyId, "look.logo": name },
    "+logoFile"
  ).lean<{ logoFile?: { type: string; bytes: unknown } | null }>();
  if (!doc?.logoFile) return null;
  return {
    type: LOGO_TYPES[name.split(".")[1] as LogoExtension],
    bytes: toBuffer(doc.logoFile.bytes),
  };
}

/** The logo of the company of the frame as part of a page, for PDFs. */
export async function logoData(): Promise<string | null> {
  const { logo } = await loadLook();
  const file = logo ? await findLogo(currentCompanyId(), logo) : null;
  return file && `data:${file.type};base64,${file.bytes.toString("base64")}`;
}

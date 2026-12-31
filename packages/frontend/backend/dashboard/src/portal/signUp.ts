/**
 * Somebody sets up a company of their own (`companySignUp`). Server only.
 *
 * The switch and its values are those of the operator, whatever company the
 * person is in. They become the first admin; the operator hears about it but
 * sees nothing of what is in there.
 */
import { randomInt } from "node:crypto";
import type { ClientSession } from "mongoose";
import type { AccessContext } from "../auth/access";
import { applyStarter } from "../builder/packages";
import { acceptTexts } from "../companies/legalStore";
import CompanyModel from "../db/models/company";
import User from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { recordChanges } from "../platform/auditStore";
import { EMPTY_COMPANY } from "../platform/company";
import { type CompanyDetails, createCompany } from "../platform/companies";
import { runAsCompany } from "../platform/companyContext";
import { companyIdentity, linkOrigin } from "../platform/companyIdentity";
import {
  type CompanySummary,
  NEW_COMPANY_KINDS,
} from "../platform/companyRules";
import { saveCompany } from "../platform/companyStore";
import type { FeatureConfig } from "../platform/features";
import { featureConfig } from "../platform/featureStore";
import { OPERATOR_ID } from "../platform/tenant";
import { type SignUpInput, type SignUpRefusal, slugsFor } from "./signUpRules";

export const signUpSettings = (): Promise<FeatureConfig<"companySignUp">> =>
  runAsCompany(OPERATOR_ID, () => featureConfig("companySignUp"));

const signedUpBy = (dbUserId: string, session?: ClientSession) =>
  CompanyModel.countDocuments(
    { createdBy: dbUserId, signedUp: true },
    session ? { session } : {}
  );

class Refused extends Error {
  constructor(readonly code: SignUpRefusal) {
    super(code);
  }
}

/** Null if this person may set up a company. */
export async function whyNoSignUp(
  dbUserId: string,
  emailAddresses: readonly string[]
): Promise<SignUpRefusal | null> {
  if (!emailAddresses.length) return "EMAIL_NOT_CONFIRMED";
  await dbConnect();
  const [count, { maxPerPerson }] = await Promise.all([
    signedUpBy(dbUserId),
    signUpSettings(),
  ]);
  return count >= maxPerPerson ? "TOO_MANY" : null;
}

/** `emailAddresses` are the confirmed ones of the person. */
export async function signUpCompany(
  person: Pick<AccessContext, "userId" | "dbUserId">,
  emailAddresses: readonly string[],
  value: SignUpInput,
  requestOrigin: string,
  /** The terms they said yes to; the route checks that it is all of them. */
  textIds: readonly string[] = []
): Promise<
  | { company: CompanyDetails }
  | { refused: SignUpRefusal }
  | { error: "SLUG_TAKEN" }
> {
  if (!emailAddresses.length) return { refused: "EMAIL_NOT_CONFIRMED" };
  await dbConnect();
  const { maxPerPerson, needsRelease } = await signUpSettings();
  const people = { adminUserId: person.dbUserId, createdBy: person.dbUserId };
  const signUp = {
    awaitsRelease: needsRelease,
    check: async (session: ClientSession) => {
      // Two at the same moment both write here, so one waits for the other
      // and then counts it.
      await User.updateOne(
        { _id: person.dbUserId },
        { $set: { companySignUpAt: new Date() } },
        { session }
      );
      if ((await signedUpBy(person.dbUserId, session)) >= maxPerPerson) {
        throw new Refused("TOO_MANY");
      }
    },
  };
  let company: CompanyDetails | null = null;
  try {
    for (const slug of slugsFor(value.name, String(randomInt(1000, 10_000)))) {
      const made = await createCompany(
        { name: value.name, kind: value.kind, slug },
        people,
        signUp
      );
      if ("error" in made) continue;
      company = made.company;
      break;
    }
  } catch (error) {
    if (error instanceof Refused) return { refused: error.code };
    throw error;
  }
  if (!company) return { error: "SLUG_TAKEN" };
  const { id, name, kind } = company;

  const { street, postalCode, city, uid } = value;
  await runAsCompany(id, async () => {
    await saveCompany({
      ...EMPTY_COMPANY,
      name,
      street,
      postalCode,
      city,
      uid,
    });
    await acceptTexts(textIds, person.dbUserId);
  });
  await runAsCompany(OPERATOR_ID, async () => {
    await applyStarter({ id, kind });
    await recordChanges(
      person,
      { entityType: "company", entityId: id },
      "create",
      "value",
      [
        { key: "Art", before: null, after: NEW_COMPANY_KINDS[value.kind] },
        { key: "Selbst angelegt", before: null, after: true },
      ],
      name
    );
    await tellOperator(company!, needsRelease, requestOrigin);
  });
  return { company };
}

/** Never fails the sign-up: the list of companies shows it too. */
async function tellOperator(
  company: CompanyDetails,
  needsRelease: boolean,
  requestOrigin: string
): Promise<void> {
  try {
    const { office } = await companyIdentity();
    if (!office) return;
    const origin = await linkOrigin(requestOrigin);
    await sendDashboardMail(
      office,
      buildDashboardMail({
        subject: `Neue Firma: ${company.name}`,
        paragraphs: [
          `„${company.name}“ hat sich selbst angelegt.`,
          needsRelease
            ? "Die Firma wartet auf Ihre Freigabe. Bis dahin kann sie nur lesen."
            : "Die Firma kann gleich arbeiten. Sie müssen nichts tun.",
        ],
        button: {
          label: "Firma ansehen",
          url: `${origin}/at-AT/dashboard/betreiber/firmen/${company.id}`,
        },
      })
    );
  } catch (error) {
    console.error("SIGN_UP_NOTICE_FAILED", error);
  }
}

/** The operator let the company in: its office hears about it. */
export const tellReleased = (
  { id, name }: Pick<CompanySummary, "id" | "name">,
  requestOrigin: string
): Promise<void> =>
  runAsCompany(id, async () => {
    try {
      const { office } = await companyIdentity();
      if (!office) return;
      await sendDashboardMail(
        office,
        buildDashboardMail({
          subject: `„${name}“ ist freigeschaltet`,
          paragraphs: [
            `Ihre Firma „${name}“ ist freigeschaltet. Sie können jetzt alles einrichten und Ihre Leute einladen.`,
          ],
          button: {
            label: "Weiter einrichten",
            url: `${await linkOrigin(requestOrigin)}/at-AT/dashboard`,
          },
        })
      );
    } catch (error) {
      console.error("RELEASE_NOTICE_FAILED", error);
    }
  });

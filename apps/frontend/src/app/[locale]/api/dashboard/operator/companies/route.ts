import { NextRequest } from "next/server";
import {
  companyNumbers,
  originOf,
} from "@com.synergy/frontend-backend-dashboard/companies/forOperator";
import { missingForHosting } from "@com.synergy/frontend-backend-dashboard/companies/outside";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { applyStarter } from "@com.synergy/frontend-backend-dashboard/builder/packages";
import {
  addressSwitches,
  areCompaniesOn,
  createCompany,
  listCompanies,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  type NewCompanyErrors,
  NEW_COMPANY_KINDS,
  parseNewCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { recordChanges } from "../../_audit";
import { json, requireUser } from "../../_auth";
import { operatorRoute } from "../../_company";
import { resolveInvitee, sendCompanyInvitation } from "../../_invitations";
import { failed, readJsonBody } from "../../_submitWrite";

const OFF =
  "„Eigene Bereiche für Firmen“ ist ausgeschaltet. Einschalten können Sie es bei den Einstellungen.";

const refuse = (fields: NewCompanyErrors, status = 400) =>
  json(
    {
      success: false,
      error: "Nicht gespeichert. Bitte die markierten Felder prüfen.",
      fields,
    },
    status
  );

/** All companies with state and counts; nothing of what is in them. */
async function handleGet() {
  try {
    const companies = await listCompanies();
    const [numbers, mayCreate, isOn] = await Promise.all([
      companyNumbers(companies),
      areCompaniesOn(),
      addressSwitches(),
    ]);
    return json({
      success: true,
      data: {
        companies: companies.map(({ look: _look, ...company }) => ({
          ...company,
          ...numbers[company.id],
        })),
        mayCreate,
        /** What is missing for own domains; only while they are on. */
        missingForDomains: isOn.companyAddresses ? missingForHosting() : [],
      },
    });
  } catch (error) {
    return failed(error);
  }
}

/**
 * Creates a company: `{ name, kind, slug, adminEmail }`. The person with this
 * address becomes its first admin and gets an invitation; the operator does
 * not become a member and does not see what is in there.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale?: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const input = parseNewCompany(await readJsonBody(req));
  if ("errors" in input) return refuse(input.errors);
  const { value } = input;

  try {
    if (!(await areCompaniesOn()))
      return json({ success: false, error: OFF }, 403);
    await dbConnect();
    const { user, userAuthId } = await resolveInvitee({
      emailAddress: value.adminEmail,
      firstName: null,
      lastName: null,
    });
    const created = await createCompany(value, {
      adminUserId: String(user._id),
      createdBy: ctx.dbUserId,
    });
    if ("error" in created) {
      return refuse(
        { slug: "Dieses Kürzel ist vergeben. Bitte ein anderes wählen." },
        409
      );
    }
    const { company } = created;
    await applyStarter(company);
    await recordChanges(
      ctx,
      { entityType: "company", entityId: company.id },
      "create",
      "value",
      [
        { key: "Art", before: null, after: NEW_COMPANY_KINDS[value.kind] },
        { key: "Kürzel", before: null, after: value.slug },
        { key: "Erster Admin", before: null, after: value.adminEmail },
      ],
      company.name
    );
    const { mailSent } = await sendCompanyInvitation({
      req,
      locale: params.locale,
      ctx,
      companyName: company.name,
      origin: await originOf(company.id, req.nextUrl.origin),
      user,
      emailAddress: value.adminEmail,
      hasAccount: !!userAuthId,
    });
    return json(
      {
        success: true,
        data: {
          company,
          mailSent,
          message: mailSent
            ? `${company.name} ist angelegt. Die Einladung ging an ${value.adminEmail}.`
            : `${company.name} ist angelegt. Die Einladung an ${value.adminEmail} ging aber nicht hinaus: Bitte sagen Sie der Person, dass sie sich mit genau dieser Adresse anmelden kann.`,
        },
      },
      201
    );
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const POST = operatorRoute(handlePost);

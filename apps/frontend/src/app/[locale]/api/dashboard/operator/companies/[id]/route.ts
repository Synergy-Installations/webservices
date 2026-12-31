import { NextRequest } from "next/server";
import { STATE_NAMES } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { setCompanyState } from "@com.synergy/frontend-backend-dashboard/companies/forOperator";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  COMPANY_STATES,
  type CompanyState,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { recordChanges } from "../../../_audit";
import { requireUser } from "../../../_auth";
import { operatorRoute } from "../../../_company";
import { failed, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../../settings/_settings";
import { tellReleased } from "@com.synergy/frontend-backend-dashboard/portal/signUp";
import { answerCompany, notFound } from "./_company";

type Context = { params: { id: string } };

const MAX_REASON = 300;

async function handleGet(_req: NextRequest, { params }: Context) {
  try {
    return await answerCompany(params.id);
  } catch (error) {
    return failed(error);
  }
}

/** `{ state, reason }`. The reason stands in the protocol of the operator. */
async function handlePatch(req: NextRequest, { params }: Context) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const input = isObject(body) ? body : {};
  const state = COMPANY_STATES.find((entry) => entry === input.state);
  const reason = readText(input.reason).slice(0, MAX_REASON);
  if (!state) return refuse({ state: "Bitte einen Zustand wählen." });
  if (!reason) return refuse({ reason: "Bitte kurz sagen, warum." });
  if (isOperatorId(params.id)) return notFound();
  try {
    const company = await findCompany(params.id);
    const found = company && (await setCompanyState(params.id, state));
    if (!company || !found) return notFound();
    const before: CompanyState = found.state;
    if (found.awaitsRelease && state === "active") {
      await tellReleased(company, req.nextUrl.origin);
    }
    if (before !== state) {
      await recordChanges(
        gate.ctx,
        { entityType: "company", entityId: params.id },
        "update",
        "value",
        [
          {
            key: "Zustand",
            before: STATE_NAMES[before],
            after: STATE_NAMES[state],
          },
          { key: "Grund", before: null, after: reason },
        ],
        company.name
      );
    }
    return await answerCompany(params.id);
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const PATCH = operatorRoute(handlePatch);

import { NextRequest } from "next/server";
import { addDomain } from "@com.synergy/frontend-backend-dashboard/companies/domainStore";
import { parseDomain } from "@com.synergy/frontend-backend-dashboard/companies/domains";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { companyRoute } from "../../../_company";
import { failed, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../_settings";
import { answerAddress } from "../_answer";
import {
  openDomains,
  purposeNames,
  readPurposes,
  recordDomain,
} from "./_domains";

/**
 * Notes an own domain: `{ host, purposes: { website, dashboard } }`. It
 * opens nothing until the company has proven that it is theirs.
 */
async function handlePost(req: NextRequest) {
  const gate = await openDomains(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const host = parseDomain(isObject(body) ? body.host : null);
  if ("error" in host) return refuse({ host: host.error });
  const purposes = readPurposes(body);
  try {
    const added = await addDomain(host.value, purposes, gate.ctx.dbUserId);
    if ("error" in added) return refuse({ host: added.error });
    await recordDomain(gate.ctx, added.id, host.value, "create", {
      key: "Eigene Adresse",
      before: null,
      after: purposeNames(purposes),
    });
    return await answerAddress();
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { ownOnly: true });

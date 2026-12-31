import { NextRequest } from "next/server";
import {
  changePurposes,
  removeDomain,
} from "@com.synergy/frontend-backend-dashboard/companies/domainStore";
import { json } from "../../../../_auth";
import { companyRoute } from "../../../../_company";
import { failed, readJsonBody } from "../../../../_submitWrite";
import { answerAddress } from "../../_answer";
import {
  openDomains,
  purposeNames,
  readPurposes,
  recordDomain,
  sorry,
} from "../_domains";

type Context = { params: { id: string } };

const notFound = () => json({ success: false, error: "Not found" }, 404);

/** What the domain is used for: `{ purposes: { website, dashboard } }`. */
async function handlePut(req: NextRequest, { params }: Context) {
  const gate = await openDomains(req);
  if ("error" in gate) return gate.error;
  const purposes = readPurposes(await readJsonBody(req));
  try {
    const changed = await changePurposes(params.id, purposes);
    if (!changed) return notFound();
    if ("error" in changed) return sorry(changed.error);
    await recordDomain(gate.ctx, params.id, changed.host, "update", {
      key: "Verwendet für",
      before: purposeNames(changed.before),
      after: purposeNames(purposes),
    });
    return await answerAddress();
  } catch (error) {
    return failed(error);
  }
}

/** Frees the domain; nobody gets there from now on. */
async function handleDelete(req: NextRequest, { params }: Context) {
  const gate = await openDomains(req);
  if ("error" in gate) return gate.error;
  try {
    const removed = await removeDomain(params.id);
    if (!removed) return notFound();
    if ("error" in removed) return sorry(removed.error);
    await recordDomain(gate.ctx, params.id, removed.host, "delete", {
      key: "Eigene Adresse",
      before: removed.host,
      after: null,
    });
    return await answerAddress();
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut, { ownOnly: true });
export const DELETE = companyRoute(handleDelete, { ownOnly: true });

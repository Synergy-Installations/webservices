import { NextRequest } from "next/server";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { becomeCustomer } from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import { companyRoute } from "../_company";
import { guestFailed } from "../_guests";
import { projectsAsOwnCustomer } from "../_ownProjects";
import { notFound, readJsonBody } from "../_submitWrite";
import { answerProjects, openCustomerSide } from "./_customerProjects";

/** Projects in which this company is the customer, at whatever company. */
async function handleGet(req: NextRequest) {
  const gate = await openCustomerSide(req);
  if ("error" in gate) return gate.error;
  try {
    return await answerProjects(gate);
  } catch (error) {
    return guestFailed(error);
  }
}

/** `{ submitId }`: the customer takes their project into the company. */
async function handlePost(req: NextRequest) {
  const gate = await openCustomerSide(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const submitId = isObject(body) ? body.submitId : null;
  try {
    // Only the customer with the confirmed address, nobody for them.
    const project = (await projectsAsOwnCustomer(gate.emailAddresses)).find(
      (entry) => entry.submitId === submitId
    );
    if (!project) return notFound();
    await runAsCompany(project.companyId, () =>
      becomeCustomer(
        project.submitId,
        { companyId: gate.ctx.company.id, emailAddress: project.emailAddress },
        gate.ctx
      )
    );
    return await answerProjects(gate, 201);
  } catch (error) {
    return guestFailed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { ownOnly: true });

import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { isOfficeStaff } from "@com.synergy/frontend-backend-dashboard/access";
import {
  personLabel,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  findCompany,
  openCompanyIds,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import type { StoredAssignment } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { projectsAsCustomer } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getClerkEmailAddresses, json, requireUser } from "../_auth";
import { withCurrentStep } from "../_currentStep";
import { waitsForSecond } from "../_customerNeeds";
import { requireFeature } from "../_features";
import { projectsAsOwnCustomer } from "../_ownProjects";
import { loadPeople } from "../_people";
import { forbidden } from "../_submitWrite";

/** The company is a customer: everybody in it, for what is theirs. */
export async function openCustomerSide(
  req: NextRequest
): Promise<
  | { ctx: AccessContext; isOffice: boolean; emailAddresses: string[] }
  | { error: Response }
> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const { ctx } = gate;
  // Whoever is only a customer or guest of this company has no part in it.
  if (ctx.role === "customer") return { error: forbidden() };
  const off = await requireFeature("businessCustomers");
  if (off) return { error: off };
  return {
    ctx,
    isOffice: isOfficeStaff(ctx),
    emailAddresses: ctx.support ? [] : await getClerkEmailAddresses(ctx.userId),
  };
}

/** Title and state, looked up in the company whose project it is. */
const projectIn = (
  companyId: string,
  submitId: string,
  link?: StoredAssignment
) =>
  runAsCompany(companyId, async () => {
    const submit = await Submit.findById(
      submitId,
      `${SUBMIT_HEADING_FIELDS} currentStepId`
    );
    if (!submit) return null;
    const { currentStep } = await withCurrentStep(submit);
    return {
      title: submitHeading(submit as never),
      state: currentStep?.title?.trim() ?? "",
      waiting: !!link && (await waitsForSecond(submitId, link)),
    };
  });

/** Of the company; without office rights only where the person takes part. */
export async function ownProjects(
  { ctx, isOffice }: { ctx: AccessContext; isOffice: boolean },
  projectId?: string
): Promise<StoredAssignment[]> {
  const links = await projectsAsCustomer(projectId);
  return isOffice
    ? links
    : links.filter(
        ({ people, createdBy }) =>
          String(createdBy) === ctx.dbUserId ||
          people.some(({ userId }) => String(userId) === ctx.dbUserId)
      );
}

export async function answerProjects(
  gate: { ctx: AccessContext; isOffice: boolean; emailAddresses: string[] },
  status = 200,
  /** Take part on their own already and could not be added. */
  refused: readonly string[] = []
): Promise<Response> {
  const [links, mine, everybody] = await Promise.all([
    ownProjects(gate),
    projectsAsOwnCustomer(gate.emailAddresses),
    loadPeople(),
  ]);
  const names = new Map(
    everybody.map((person) => [
      person._id,
      personLabel(person) || person.emailAddress,
    ])
  );
  const taken = new Set(
    (await projectsAsCustomer()).map(({ submitId }) => String(submitId))
  );
  const companyName = async (id: string) => (await findCompany(id))?.name ?? "";
  const reachable = new Set(await openCompanyIds());
  const [projects, open] = await Promise.all([
    Promise.all(
      links
        .filter(({ tenantId }) => reachable.has(tenantId))
        .map(async (link) => {
          const submitId = String(link.submitId);
          const project = await projectIn(link.tenantId, submitId, link);
          return (
            project && {
              id: String(link._id),
              submitId,
              company: await companyName(link.tenantId),
              ...project,
              projectNumber: link.projectNumber,
              costCentre: link.costCentre,
              /** Has it with their own address, whoever else takes part. */
              customer: {
                id: String(link.createdBy),
                name: names.get(String(link.createdBy)) ?? "",
              },
              people: link.people.map(({ userId }) => String(userId)),
            }
          );
        })
    ),
    Promise.all(
      mine
        .filter(({ submitId }) => !taken.has(submitId))
        .map(async ({ submitId, companyId }) => {
          const project = await projectIn(companyId, submitId);
          return (
            project && {
              submitId,
              company: await companyName(companyId),
              title: project.title,
            }
          );
        })
    ),
  ]);
  return json(
    {
      success: true,
      data: {
        projects: projects.filter((entry) => !!entry),
        /** Only this person sees them: private ones may be among them. */
        open: open.filter((entry) => !!entry),
        people: Array.from(names, ([id, name]) => ({ id, name })),
        mayManage: gate.isOffice,
        ...(refused.length
          ? { refused: refused.map((id) => names.get(id) ?? "") }
          : {}),
      },
    },
    status
  );
}

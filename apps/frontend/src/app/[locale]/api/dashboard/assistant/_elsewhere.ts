import { FEATURE_OF_ROLE } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/roles";
import { ToolError } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  findCompany,
  openCompanyIds,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  currentCompanyId,
  isAtOwnAddress,
  isConfined,
  runAsCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { membershipsOf } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import type { CompanySummary } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { loadDbUser } from "../_auth";
import { companyOfProject } from "../_company";
import { allowed, NOT_THERE, once, type ToolContext } from "./_context";
import { openProject } from "./_open";

/**
 * Projects of other companies. A conversation belongs to one company and
 * knows its data only, and beside it the projects somewhere else in which
 * the person is a guest or the customer: there they are asked for with the
 * few rights they have, in the frame of that company, and only if it uses
 * the assistant for its guests itself.
 */

/** The other company, and what the person is there. */
export interface Elsewhere {
  company: CompanySummary;
  context: ToolContext;
}

/** Null: the project belongs to the company of the conversation. */
export async function elsewhereOf(
  context: ToolContext,
  submitId: string
): Promise<Elsewhere | null> {
  const companyId = await companyOfProject(submitId);
  return companyId === currentCompanyId()
    ? null
    : once(context, `elsewhere ${submitId}`, () =>
        openElsewhere(context, submitId, companyId)
      );
}

/** Runs `work` where the project belongs. */
export async function whereItBelongs<T>(
  context: ToolContext,
  submitId: string,
  work: (context: ToolContext, company: CompanySummary | null) => Promise<T>
): Promise<T> {
  const elsewhere = await elsewhereOf(context, submitId);
  return elsewhere
    ? runAsCompany(elsewhere.company.id, () =>
        work(elsewhere.context, elsewhere.company)
      )
    : work(context, null);
}

async function openElsewhere(
  context: ToolContext,
  submitId: string,
  companyId: string
): Promise<Elsewhere> {
  const { ctx, req } = context;
  // Under the address of a company there is only that company.
  if (isConfined() || isAtOwnAddress()) throw new ToolError(NOT_THERE);
  const [open, company, memberships] = await Promise.all([
    openCompanyIds(),
    findCompany(companyId),
    loadDbUser(ctx.userId).then(membershipsOf),
  ]);
  if (!company || !open.includes(companyId)) throw new ToolError(NOT_THERE);
  return runAsCompany(companyId, async () => {
    const isMember = memberships.some((entry) => entry.companyId === companyId);
    // Not even that it exists: they may be shut out there.
    const gate = isMember ? null : await allowed(openProject(req, submitId));
    if (!gate || gate.ctx.support) {
      throw new ToolError(
        "Dieses Projekt gehört zu einer anderen Firma, in der diese Person selbst arbeitet. Sie wechselt oben zu dieser Firma und fragt dort."
      );
    }
    if (!(await isFeatureOn(FEATURE_OF_ROLE[gate.role]))) {
      throw new ToolError(
        `Das Projekt gehört zur Firma „${company.name}“. Sie verwendet den Assistenten dafür nicht. Auf der Seite des Projekts geht alles wie gewohnt.`
      );
    }
    return {
      company,
      context: { ...context, ctx: gate.ctx, role: gate.role, seen: new Map() },
    };
  });
}

/**
 * Of a list with projects of several companies: only what the assistant may
 * know, so nothing from a company that does not use it.
 */
export async function withoutSilentCompanies<
  T extends { company?: { id: string } | null },
>(entries: readonly T[]): Promise<T[]> {
  const ids = Array.from(
    new Set(entries.flatMap(({ company }) => company?.id ?? []))
  );
  const answers = await Promise.all(
    ids.map((id) =>
      id === currentCompanyId()
        ? true
        : runAsCompany(id, () => isFeatureOn("dashboardAssistant"))
    )
  );
  const known = new Set(ids.filter((_, index) => answers[index]));
  return entries.filter(({ company }) => !company || known.has(company.id));
}

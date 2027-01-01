import type { NextRequest } from "next/server";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  type AccessContext,
  canReadSubmit,
  type OrderRole,
  orderRole,
} from "@com.synergy/frontend-backend-dashboard/access";
import type { ChatPlace } from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import { FEATURE_OF_ROLE } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/roles";
import type { DashboardAssistantFeature } from "@com.synergy/frontend-backend-dashboard/assistant/limits";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { getClerkEmailAddresses, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { roleIn } from "../_order";
import {
  forbidden,
  openSubmitForWrite,
  type SubmitWriteGate,
} from "../_submitWrite";

/** Who talks to the assistant, and where. */
export interface AssistantGate {
  ctx: AccessContext;
  /** The side they are on: decides which assistant they get. */
  role: OrderRole;
  feature: DashboardAssistantFeature;
  place: ChatPlace;
}

/** An Anfrage somebody may read, and the side they are on. */
export type ProjectGate = SubmitWriteGate & { role: OrderRole };

export async function openProject(
  req: NextRequest,
  submitId: string
): Promise<ProjectGate | { error: Response }> {
  const gate = await openSubmitForWrite(req, submitId);
  if ("error" in gate) return gate;
  return (await canReadSubmit(gate.ctx, gate.submit, gate.getEmailAddresses))
    ? { ...gate, role: await roleIn(gate) }
    : { error: forbidden() };
}

/** Outside of an Anfrage: who has sent one is a customer. */
export async function roleOutside(ctx: AccessContext): Promise<OrderRole> {
  const role = orderRole(ctx, false);
  if (role !== "guest") return role;
  const own = await Submit.exists({
    emailAddress: { $in: await getClerkEmailAddresses(ctx.userId) },
  });
  return own ? "customer" : "guest";
}

/**
 * Logged in, and for the conversation of an Anfrage (`?submitId=`) may read
 * it: checked every time, so a conversation is closed to whoever is no longer
 * let in.
 */
export async function identify(
  req: NextRequest
): Promise<AssistantGate | { error: Response }> {
  const submitId = req.nextUrl.searchParams.get("submitId");
  if (!submitId) {
    const gate = await requireUser(req);
    if ("error" in gate) return gate;
    const role = await roleOutside(gate.ctx);
    return {
      ctx: gate.ctx,
      role,
      feature: FEATURE_OF_ROLE[role],
      place: { ownerId: gate.ctx.dbUserId, submitId: null },
    };
  }
  const gate = await openProject(req, submitId);
  if ("error" in gate) return gate;
  const { ctx, role } = gate;
  return {
    ctx,
    role,
    feature: FEATURE_OF_ROLE[role],
    place: { ownerId: ctx.dbUserId, submitId },
  };
}

/** The same, and the assistant is switched on for this side. */
export async function openAssistant(
  req: NextRequest
): Promise<AssistantGate | { error: Response }> {
  const gate = await identify(req);
  if ("error" in gate) return gate;
  const off = await requireFeature(gate.feature);
  return off ? { error: off } : gate;
}

export const isAssistantOn = ({ feature }: AssistantGate): Promise<boolean> =>
  isFeatureOn(feature);

/**
 * „Was der Assistent über unsere Firma wissen soll“, as material. Not for
 * customers and guests: administrators may have written down things that stay
 * in the house.
 */
export async function aboutCompany({ role }: AssistantGate): Promise<string> {
  if (role !== "office" && role !== "crew") return "";
  if (!(await isFeatureOn("assistantKnowledge"))) return "";
  const { text } = await loadSetup("assistant");
  return text && `Was die Firma über sich geschrieben hat:\n${text}`;
}

/** Names for Claude, as material: who asks, and what the Anfrage is called. */
export async function namesFor({ ctx, place }: AssistantGate): Promise<string> {
  const [person, submit] = await Promise.all([
    User.findById(ctx.dbUserId, "firstName lastName").lean<{
      firstName?: string | null;
      lastName?: string | null;
    }>(),
    place.submitId
      ? Submit.findById(place.submitId, SUBMIT_HEADING_FIELDS).lean<
          Parameters<typeof submitHeading>[0]
        >()
      : null,
  ]);
  const name = [person?.firstName, person?.lastName].filter(Boolean).join(" ");
  return [
    ctx.company.name && `Firma: ${ctx.company.name}`,
    name && `Es fragt: ${name}`,
    submit && `Offene Anfrage: ${submitHeading(submit)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

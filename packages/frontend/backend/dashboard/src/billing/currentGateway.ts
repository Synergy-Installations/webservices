/** The payment service that may be used here, if there is one. Server only. */
import type { BillingGateway } from "./gateway";
import {
  SERVICE_PROBLEMS,
  serviceAccess,
  type ServiceProblem,
} from "./stripeAccess";

let made: { key: string; secret: string; gateway: BillingGateway } | null =
  null;
/** For tests. */
let instead: BillingGateway | null | undefined;
export function useGatewayInTests(
  gateway: BillingGateway | null | undefined
): void {
  if (process.env.NODE_ENV !== "test") throw new Error("Only for tests");
  instead = gateway;
}

/**
 * Null: no key, or one that must not be used here. Then only „auf Rechnung“
 * works, and nothing is asked from Stripe.
 */
export async function billingGateway(): Promise<BillingGateway | null> {
  if (instead !== undefined) return instead;
  const access = serviceAccess(process.env);
  if (access.kind === "none") {
    if (access.problem !== "missing") {
      console.error("STRIPE_NOT_USED", access.problem);
    }
    return null;
  }
  if (access.kind === "simulated") {
    return (await import("./simulatedGateway")).simulatedGateway;
  }
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (made?.key !== access.key || made.secret !== secret) {
    // Loaded only where it is needed: the package is large.
    const { stripeGateway } = await import("./stripeGateway");
    made = {
      key: access.key,
      secret,
      gateway: stripeGateway(access.mode, access.key, secret || undefined),
    };
  }
  return made.gateway;
}

/** For the operator: why nothing can be paid here. */
export function gatewayProblem(): {
  problem: ServiceProblem;
  message: string;
} | null {
  if (instead !== undefined) return null;
  const access = serviceAccess(process.env);
  return access.kind === "none"
    ? { problem: access.problem, message: SERVICE_PROBLEMS[access.problem] }
    : null;
}

/** Without it Stripe cannot tell us anything. */
export const isWebhookReady = (): boolean =>
  !!process.env.STRIPE_WEBHOOK_SECRET?.trim();

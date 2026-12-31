import type { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  PURPOSES,
  type Purpose,
  type Purposes,
} from "@com.synergy/frontend-backend-dashboard/companies/domains";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { recordChanges } from "../../../_audit";
import { json, requireAdmin } from "../../../_auth";
import { requireFeature } from "../../../_features";

/**
 * Who may change the own domains of a company, and how often: each look asks
 * the DNS and the hosting.
 */
export async function openDomains(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("companyAddresses");
  if (off) return { error: off };
  if (gate.ctx.isOperator) {
    return { error: json({ success: false, error: "Not found" }, 404) };
  }
  const { allowed } = await checkRateLimit("company-domain", req.headers);
  return allowed
    ? { ctx: gate.ctx }
    : {
        error: json(
          {
            success: false,
            error:
              "Das war gerade oft hintereinander. Bitte in einer Stunde noch einmal versuchen.",
          },
          429
        ),
      };
}

export const sorry = (error: string) => json({ success: false, error }, 409);

export const readPurposes = (body: unknown): Purposes => {
  const input = isObject(body) && isObject(body.purposes) ? body.purposes : {};
  return {
    website: input.website === true,
    dashboard: input.dashboard === true,
  };
};

/** „Fragebögen, Dashboard“; null for none. */
export const purposeNames = (purposes: Purposes): string | null =>
  (Object.keys(PURPOSES) as Purpose[])
    .filter((purpose) => purposes[purpose])
    .map((purpose) => PURPOSES[purpose].label)
    .join(", ") || null;

export const recordDomain = (
  ctx: AccessContext,
  id: string,
  host: string,
  action: "create" | "update" | "delete",
  change: { key: string; before: string | null; after: string | null }
) =>
  recordChanges(
    ctx,
    { entityType: "companyAddress", entityId: id },
    action,
    "value",
    [change],
    host
  );

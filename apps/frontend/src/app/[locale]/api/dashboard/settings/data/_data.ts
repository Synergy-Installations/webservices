import { NextRequest } from "next/server";
import { json, requireAdmin } from "../../_auth";
import { requireFeature } from "../../_features";

/**
 * Admins of the company itself. Somebody who was let in for help sees the
 * pages of the company, but never takes its data along.
 */
export async function requireOwnAdmin(
  req: NextRequest,
  feature: "dataExport" | "companyClosing" = "dataExport"
) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature(feature);
  if (off) return { error: off };
  return gate.ctx.support
    ? {
        error: json(
          {
            success: false,
            error: "Das können nur die Administratoren der Firma selbst.",
          },
          403
        ),
      }
    : gate;
}

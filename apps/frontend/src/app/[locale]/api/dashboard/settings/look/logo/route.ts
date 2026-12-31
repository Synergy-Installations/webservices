import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  type CheckedLogo,
  checkLogo,
  MAX_LOGO_BYTES,
} from "@com.synergy/frontend-backend-dashboard/companies/logo";
import {
  loadLook,
  saveLogo,
} from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import { json, requireAdmin } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { failed } from "../../../_submitWrite";
import { recordSettings } from "../../_settings";

/**
 * PUT: the picture itself is the body. What it is follows from its bytes,
 * never from a name or type the browser sends; an SVG is written anew.
 */
async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    // Checked again below: the header is only what the browser says.
    const isTooBig =
      Number(req.headers.get("content-length") ?? 0) > MAX_LOGO_BYTES;
    const checked = checkLogo(
      isTooBig
        ? Buffer.alloc(MAX_LOGO_BYTES + 1)
        : Buffer.from(await req.arrayBuffer())
    );
    if ("error" in checked) {
      return json({ success: false, error: checked.error }, 400);
    }
    return await save(gate.ctx, checked.value);
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return await save(gate.ctx, null);
  } catch (error) {
    return failed(error);
  }
}

async function save(ctx: AccessContext, logo: CheckedLogo | null) {
  const before = await saveLogo(logo);
  const next = await loadLook();
  if (before.logo !== next.logo) {
    await recordSettings(ctx, "look", [
      {
        key: "Logo",
        before: before.logo ? "Eigenes Logo" : null,
        after: next.logo
          ? before.logo
            ? "Neues eigenes Logo"
            : "Eigenes Logo"
          : null,
      },
    ]);
  }
  return json({ success: true, data: next });
}

export const PUT = companyRoute(handlePut);
export const DELETE = companyRoute(handleDelete);

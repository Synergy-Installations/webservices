import { NextRequest } from "next/server";
import { findPicture } from "@com.synergy/frontend-backend-dashboard/services/pictureStore";
import { requireUser } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { failed, notFound } from "../../../_submitWrite";

/** An example picture of this company; nothing in it is about a customer. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("services");
  if (off) return off;
  try {
    const picture = await findPicture(params.id);
    if (!picture) return notFound();
    return new Response(new Uint8Array(picture.bytes), {
      headers: {
        "Content-Type": picture.type,
        // It never changes: another picture has another id.
        "Cache-Control": "private, max-age=86400, immutable",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);

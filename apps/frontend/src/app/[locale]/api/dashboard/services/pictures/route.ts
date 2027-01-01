import { NextRequest } from "next/server";
import { MAX_PICTURE_BYTES } from "@com.synergy/frontend-backend-dashboard/services/picture";
import { savePicture } from "@com.synergy/frontend-backend-dashboard/services/pictureStore";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { badRequest, failed } from "../../_submitWrite";

/**
 * An example picture for a requirement: the picture itself is the body. It
 * counts once the service is saved with its id.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("services");
  if (off) return off;
  try {
    // Checked again below: the header is only what the browser says.
    const isTooBig =
      Number(req.headers.get("content-length") ?? 0) > MAX_PICTURE_BYTES;
    const saved = await savePicture(
      req.nextUrl.searchParams.get("name") ?? "",
      isTooBig
        ? Buffer.alloc(MAX_PICTURE_BYTES + 1)
        : Buffer.from(await req.arrayBuffer())
    );
    return "error" in saved
      ? badRequest(saved.error)
      : json({ success: true, data: saved }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost);

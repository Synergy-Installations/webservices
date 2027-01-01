import { NextRequest } from "next/server";
import { findPicture } from "@com.synergy/frontend-backend-dashboard/services/pictureStore";
import { projectRoute } from "../../../../../_company";
import { openRequest, requestFailed } from "../../../../../_requests";
import { notFound } from "../../../../../_submitWrite";

/** „So sieht ein gutes Foto aus“, for whoever was asked. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; requestId: string } }
) {
  const opened = await openRequest(req, params);
  if ("error" in opened) return opened.error;
  try {
    const picture = await findPicture(opened.request.picture);
    if (!picture) return notFound();
    return new Response(new Uint8Array(picture.bytes), {
      headers: {
        "Content-Type": picture.type,
        "Cache-Control": "private, max-age=86400",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return requestFailed(error);
  }
}

export const GET = projectRoute(handleGet);

import { NextRequest } from "next/server";
import Qualification, {
  type QualificationInterface,
} from "@com.synergy/frontend-backend-dashboard/models/qualification";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  listQualifications,
  soonDays,
} from "@com.synergy/frontend-backend-dashboard/portal/crewStore";
import {
  PROOF_PROBLEM,
  proofName,
  proofType,
} from "@com.synergy/frontend-backend-dashboard/portal/proofFile";
import {
  parseQualification,
  QUALIFICATION_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/portal/qualifications";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { openGuestSide } from "../../../_guests";
import { failed, notFound, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../../settings/_settings";

type Context = { params: { qualificationId: string } };

const answer = async () =>
  json({
    success: true,
    data: { list: await listQualifications(), soonDays: await soonDays() },
  });

async function open(req: NextRequest, id: string) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate;
  return isDocumentId(id) ? gate : { error: notFound() };
}

/** The proof, only for the admins of the company itself. */
async function handleGet(req: NextRequest, { params }: Context) {
  const gate = await open(req, params.qualificationId);
  if ("error" in gate) return gate.error;
  try {
    const found = await Qualification.findById(params.qualificationId)
      .select("+file.bytes")
      .lean<QualificationInterface>();
    const bytes = found?.file?.bytes as
      | (Buffer & { buffer: ArrayBuffer })
      | undefined;
    if (!found?.file || !bytes) return notFound();
    return new Response(new Uint8Array(Buffer.from(bytes.buffer ?? bytes)), {
      headers: {
        "Content-Type": found.file.type,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(found.file.name)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failed(error);
  }
}

/** `{ kind, name, validUntil }`, or the proof itself as the body. */
async function handlePut(req: NextRequest, { params }: Context) {
  const gate = await open(req, params.qualificationId);
  if ("error" in gate) return gate.error;
  const filter = { _id: params.qualificationId };
  try {
    let set: Record<string, unknown>;
    if (req.headers.get("content-type")?.startsWith("application/json")) {
      const parsed = parseQualification(await readJsonBody(req));
      if ("errors" in parsed) return refuse(parsed.errors);
      set = { ...parsed.value };
    } else {
      const announced = Number(req.headers.get("content-length") ?? 0);
      if (announced > QUALIFICATION_LIMITS.bytes) {
        return refuse({ file: PROOF_PROBLEM });
      }
      const bytes = Buffer.from(await req.arrayBuffer());
      const type = proofType(bytes);
      if (!type || bytes.length > QUALIFICATION_LIMITS.bytes) {
        return refuse({ file: PROOF_PROBLEM });
      }
      const name = proofName(req.nextUrl.searchParams.get("name") ?? "");
      set = { file: { name, type, bytes } };
    }
    const { matchedCount } = await Qualification.updateOne(filter, {
      $set: set,
    });
    return matchedCount ? await answer() : notFound();
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Context) {
  const gate = await open(req, params.qualificationId);
  if ("error" in gate) return gate.error;
  try {
    await Qualification.deleteOne({ _id: params.qualificationId });
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut, { inReadOnly: true });
export const DELETE = companyRoute(handleDelete, { inReadOnly: true });

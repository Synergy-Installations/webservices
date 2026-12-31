import { NextRequest } from "next/server";
import ExtraServiceModel from "@com.synergy/frontend-backend-dashboard/models/extraService";
import { announce } from "@com.synergy/frontend-backend-dashboard/daily/notify";
import { officeOf } from "@com.synergy/frontend-backend-dashboard/daily/noticeReceiver";
import {
  finishSigned,
  tasksOfDefects,
} from "@com.synergy/frontend-backend-dashboard/documents/finishSigned";
import {
  closeAcceptance,
  reopenAcceptance,
  storeSigned,
} from "@com.synergy/frontend-backend-dashboard/documents/signatureStore";
import {
  isSignedKind,
  parseSigning,
  SIDES_OF,
  SIGNATURE_SIDES,
  type SignedDocument,
} from "@com.synergy/frontend-backend-dashboard/documents/signatures";
import { extraStep } from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import {
  isDocumentId,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  agree,
  extraRef,
} from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import { recordChanges } from "../../../../_audit";
import { json } from "../../../../_auth";
import { projectRoute } from "../../../../_company";
import type { OrderGate } from "../../../../_order";
import { nameOf } from "../../../../_people";
import { badRequest, failed, readJsonBody } from "../../../../_submitWrite";
import { refuse } from "../../../../partners/_prices";
import { actorOf } from "../../work/_work";
import {
  answerWithSignatures,
  changedMeanwhile,
  finishInput,
  openSignable,
  openSignatures,
  type Signable,
} from "../_signatures";

/** PDF, Abschlussmappe and mails belong to the same request. */
export const maxDuration = 60;

type Params = { params: { locale: string; id: string } };

/** ?kind=&item=: what the page shows before somebody signs. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openSignatures(req, params.id);
  if ("error" in gate) return gate.error;
  const kind = req.nextUrl.searchParams.get("kind");
  const itemId = req.nextUrl.searchParams.get("item") ?? "";
  if (!isSignedKind(kind) || !isDocumentId(itemId)) return badRequest();
  try {
    const signable = await openSignable(gate, kind, itemId);
    if ("error" in signable) return signable.error;
    const { content, hash, names, place } = signable;
    return json({
      success: true,
      data: {
        kind,
        itemId,
        content,
        hash,
        names,
        place,
        sides: SIDES_OF[kind],
      },
    });
  } catch (error) {
    return failed(error);
  }
}

/** False: somebody was faster. `undo` if the signature cannot be stored. */
async function close(
  gate: OrderGate,
  signable: Signable,
  customer: string,
  now: Date
): Promise<{ undo: () => Promise<unknown> } | null> {
  if (signable.kind === "acceptance") {
    const { acceptance } = signable;
    return (await closeAcceptance(acceptance, now))
      ? { undo: () => reopenAcceptance(acceptance) }
      : null;
  }
  const { service } = signable;
  const filter = { _id: service._id, submitId: gate.submitId };
  const step = extraStep("confirm", actorOf(gate), service, {
    now,
    name: customer,
    isSigned: true,
  });
  if ("error" in step) return null;
  const { matchedCount } = await ExtraServiceModel.updateOne(
    { ...filter, ...step.filter },
    { $set: step.update },
    { runValidators: true }
  );
  return matchedCount
    ? {
        undo: () =>
          ExtraServiceModel.updateOne(filter, { $set: { confirmed: null } }),
      }
    : null;
}

const record = ({ ctx, submitId }: OrderGate, signed: SignedDocument) =>
  recordChanges(
    ctx,
    { entityType: "signature", entityId: signed._id, submitId },
    "create",
    "release",
    signed.signatures.map(({ side, name }) => ({
      key: `Unterschrift ${SIGNATURE_SIDES[side]}`,
      before: null,
      after: name,
    })),
    signed.content.title
  );

/**
 * In companies where two people agree, the first one only agrees; what the
 * second one signs is what counts.
 */
const mayCustomerSign = async (
  { role, submitId, ctx }: OrderGate,
  signable: Signable
): Promise<boolean> =>
  role !== "customer" ||
  signable.kind !== "extraService" ||
  agree(
    submitId,
    {
      ref: extraRef(signable.service),
      cents: null,
      name: await nameOf(ctx.dbUserId),
    },
    ctx
  );

/**
 * { kind, item, hash, place, signatures: [{ side, name, strokes }] }
 * `hash`: the checksum of what was on the screen, so that nobody signs
 * something else than they read.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openSignatures(req, params.id);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || !isSignedKind(body.kind)) return badRequest();
  const itemId = readText(body.item);
  if (!isDocumentId(itemId)) return badRequest();
  try {
    const { kind } = body;
    const signable = await openSignable(gate, kind, itemId);
    if ("error" in signable) return signable.error;
    const parsed = parseSigning(body, kind);
    if ("errors" in parsed) return refuse(parsed.errors);
    const { hash, place, signatures } = parsed.value;
    if (hash !== signable.hash) {
      return changedMeanwhile(
        "Der Inhalt hat sich gerade geändert. Bitte noch einmal ansehen und dann unterschreiben."
      );
    }
    if (!(await mayCustomerSign(gate, signable))) {
      return await answerWithSignatures(gate, { isWaiting: true });
    }
    const now = new Date();
    const customer =
      signatures.find(({ side }) => side === "customer")?.name ?? "";
    const closed = await close(gate, signable, customer, now);
    if (!closed) return changedMeanwhile();
    let signed: SignedDocument;
    try {
      signed = await storeSigned({
        submitId: gate.submitId,
        kind,
        itemId,
        content: signable.content,
        hash,
        signatures,
        place,
        signedAt: now,
        signedBy: gate.ctx.dbUserId,
      });
    } catch (error) {
      await closed.undo();
      throw error;
    }
    // Signed. Whatever fails from here on can be done again.
    await record(gate, signed);
    const { title } = signed.content;
    const tasks =
      signable.kind === "acceptance"
        ? await tasksOfDefects(signable.acceptance, title, gate.ctx.dbUserId)
        : 0;
    const problems = await finishSigned(
      signed,
      await finishInput(req, gate, params.locale)
    );
    await announce({
      to: (await officeOf(gate.submitId)).filter(
        (userId) => userId !== gate.ctx.dbUserId
      ),
      notices: [
        {
          occasion: "signature",
          text: `Unterschrieben: ${title}`,
          path: `/dashboard/submits/${gate.submitId}/unterlagen`,
          submitId: gate.submitId,
          key: `signed:${signed._id}`,
        },
      ],
    }).catch((error: unknown) => console.error("SIGNED_NOT_TOLD", error));
    return await answerWithSignatures(
      gate,
      { signedId: signed._id, tasks, problems },
      201
    );
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);

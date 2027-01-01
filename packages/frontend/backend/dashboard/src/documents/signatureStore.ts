/** Abnahmeprotokolle and what was signed. Server only. */
import { createHash } from "crypto";
import { Types } from "mongoose";
import type { StoredFile } from "../auth/submitInput";
import AcceptanceModel, {
  type AcceptanceInterface,
} from "../db/models/acceptance";
import SignedDocumentModel, {
  type SignedDocumentInterface,
} from "../db/models/signedDocument";
import type { Acceptance, AcceptanceInput } from "./acceptance";
import {
  contentText,
  type SignedContent,
  type SignedDocument,
  type SignedKind,
} from "./signatures";

const toAcceptance = (stored: AcceptanceInterface): Acceptance => ({
  _id: String(stored._id),
  submitId: String(stored.submitId),
  day: stored.day,
  place: stored.place ?? "",
  people: stored.people ?? "",
  scope: stored.scope ?? "",
  result: stored.result ?? null,
  remarks: stored.remarks ?? "",
  defects: (stored.defects ?? []).map((defect) => ({
    id: defect.id,
    text: defect.text,
    dueDate: defect.dueDate ?? null,
    photos: defect.photos ?? [],
  })),
  ...(stored.checks?.length
    ? {
        checks: stored.checks.map(({ id, service, text, done }) => ({
          id,
          service: service ?? "",
          text,
          done: done === true,
        })),
      }
    : {}),
  revision: stored.revision ?? 1,
  createdBy: stored.createdBy,
  signedAt: stored.signedAt ?? null,
});

const toSigned = (stored: SignedDocumentInterface): SignedDocument => ({
  _id: String(stored._id),
  submitId: String(stored.submitId),
  kind: stored.kind,
  itemId: String(stored.itemId),
  content: {
    title: stored.content.title,
    facts: (stored.content.facts ?? []).map(([label, value]) => [label, value]),
    parts: (stored.content.parts ?? []).map(({ title, text, photos }) => ({
      title,
      text: text ?? "",
      photos: (photos ?? []).map(({ name, filePath }) => ({ name, filePath })),
    })),
    statement: stored.content.statement ?? "",
  },
  hash: stored.hash,
  signatures: stored.signatures.map(({ side, name, strokes }) => ({
    side,
    name,
    strokes: strokes.map((stroke) => [...stroke]),
  })),
  place: stored.place,
  signedAt: stored.signedAt,
  signedBy: stored.signedBy,
  pdf: stored.pdf ?? null,
});

/** The checksum that stands on the paper. */
export const checksumOf = (
  content: SignedContent,
  about: { submitId: string; kind: SignedKind; itemId: string }
): string =>
  createHash("sha256").update(contentText(content, about)).digest("hex");

/** Is it still what was signed? */
export const isUnchanged = (signed: SignedDocument): boolean =>
  checksumOf(signed.content, signed) === signed.hash;

export async function readAcceptances(submitId: string): Promise<Acceptance[]> {
  const stored = await AcceptanceModel.find({ submitId })
    .sort({ createdAt: -1 })
    .lean<AcceptanceInterface[]>();
  return stored.map(toAcceptance);
}

export async function findAcceptance(
  submitId: string,
  _id: string
): Promise<Acceptance | null> {
  const stored = await AcceptanceModel.findOne({
    _id,
    submitId,
  }).lean<AcceptanceInterface>();
  return stored && toAcceptance(stored);
}

export async function createAcceptance(
  submitId: string,
  input: AcceptanceInput,
  createdBy: string
): Promise<string> {
  const _id = new Types.ObjectId();
  await AcceptanceModel.create({ _id, submitId, ...input, createdBy });
  return String(_id);
}

/** Only what nobody signed and nobody changed meanwhile. */
const draft = ({ _id, submitId, revision }: Acceptance) => ({
  _id,
  submitId,
  revision,
  signedAt: null,
});

export async function saveAcceptance(
  before: Acceptance,
  input: AcceptanceInput
): Promise<boolean> {
  const { matchedCount } = await AcceptanceModel.updateOne(
    draft(before),
    { $set: input, $inc: { revision: 1 } },
    { runValidators: true }
  );
  return matchedCount > 0;
}

export async function deleteAcceptance(before: Acceptance): Promise<boolean> {
  const { deletedCount } = await AcceptanceModel.deleteOne(draft(before));
  return deletedCount > 0;
}

/** From here on it cannot be changed. False: somebody was faster. */
export async function closeAcceptance(
  before: Acceptance,
  now: Date
): Promise<boolean> {
  const { matchedCount } = await AcceptanceModel.updateOne(draft(before), {
    $set: { signedAt: now },
  });
  return matchedCount > 0;
}

/** If the signature could not be stored after all. */
export async function reopenAcceptance({
  _id,
  submitId,
}: Acceptance): Promise<void> {
  await AcceptanceModel.updateOne(
    { _id, submitId },
    { $set: { signedAt: null } }
  );
}

export async function readSigned(submitId: string): Promise<SignedDocument[]> {
  const stored = await SignedDocumentModel.find({ submitId })
    .sort({ signedAt: -1 })
    .lean<SignedDocumentInterface[]>();
  return stored.map(toSigned);
}

export async function findSigned(
  submitId: string,
  _id: string
): Promise<SignedDocument | null> {
  const stored = await SignedDocumentModel.findOne({
    _id,
    submitId,
  }).lean<SignedDocumentInterface>();
  return stored && toSigned(stored);
}

export async function storeSigned(
  signed: Omit<SignedDocument, "_id" | "pdf">
): Promise<SignedDocument> {
  const _id = new Types.ObjectId();
  await SignedDocumentModel.create({ _id, ...signed, pdf: null });
  return { ...signed, _id: String(_id), pdf: null };
}

export async function noteSignedPdf(
  { _id, submitId }: SignedDocument,
  pdf: StoredFile
): Promise<void> {
  await SignedDocumentModel.updateOne(
    { _id, submitId, pdf: null },
    { $set: { pdf } }
  );
}

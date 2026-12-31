/**
 * The PDF of a released offer: made once, stored with the files of the
 * Anfrage in a folder of its own. Server only.
 *
 * The folder is private: a Subfirma that works on the same Anfrage must not
 * read the prices for the customer.
 */
import { Types } from "mongoose";
import { ownBlocks } from "../builder/ownText";
import Asset from "../db/models/asset";
import User from "../db/models/user";
import Vault from "../db/models/vault";
import { companyPdf } from "../pdf/companyPdf";
import { timeLimit } from "../platform/timeLimit";
import { storeSubmitFile } from "../storage/storedFiles";
import { offerForCustomer } from "./customerView";
import { isReleased, Offer } from "./offer";
import { OFFER_BLOCKS, offerDocument, offerFilename } from "./offerPdf";
import { notePdf, OfferError } from "./offerStore";

const PDF = "application/pdf";
export const OFFER_FOLDER = "Angebote";

/** The same page for the preview of a draft and for the stored file. */
export async function renderOfferPdf(
  offer: Offer,
  origin: string
): Promise<Buffer> {
  // Accepting online plays no role on paper.
  const view = offerForCustomer(offer, { acceptOnline: false });
  return companyPdf({
    origin,
    ...offerDocument(view, await ownBlocks(OFFER_BLOCKS)),
  });
}

/** Stores the PDF; says in a sentence why if that fails. */
async function store(submitId: string, filename: string, bytes: Buffer) {
  if (!process.env.UPLOAD_TOKEN_SECRET) {
    throw new OfferError(
      "Das PDF lässt sich nicht ablegen: Der Speicher für Dateien ist nicht eingerichtet.",
      503
    );
  }
  try {
    return await timeLimit(20_000)(() =>
      storeSubmitFile({ submitId, filename, contentType: PDF, bytes })
    );
  } catch (error) {
    console.error("OFFER_PDF_UPLOAD_FAILED", error);
    throw new OfferError(
      "Das PDF ließ sich nicht ablegen. Bitte gleich noch einmal versuchen.",
      503
    );
  }
}

/** The folder „Angebote“, with these people as readers. */
async function offerFolder(
  submitId: string,
  readerIds: string[]
): Promise<Types.ObjectId> {
  const users = await User.find(
    { _id: { $in: readerIds } },
    "createdUserAuthId"
  ).lean<{ _id: Types.ObjectId; createdUserAuthId?: string | null }[]>();
  const members = users.map((user) => ({
    userUid: String(user._id),
    ...(user.createdUserAuthId ? { userAuthId: user.createdUserAuthId } : {}),
    rights: ["read"],
    modifiedAt: new Date(),
  }));
  const existing = await Vault.findOne(
    { submitId, title: OFFER_FOLDER, visibility: "private" },
    "members"
  ).lean<{ _id: Types.ObjectId; members?: { userUid?: unknown }[] }>();
  if (existing) {
    const there = new Set(
      (existing.members ?? []).map(({ userUid }) => String(userUid))
    );
    const missing = members.filter(({ userUid }) => !there.has(userUid));
    if (missing.length) {
      await Vault.updateOne(
        { _id: existing._id },
        { $push: { members: { $each: missing } } }
      );
    }
    return existing._id;
  }
  const last = await Vault.findOne({ submitId }, "order")
    .sort({ order: -1 })
    .lean<{ order?: number }>();
  const created = await Vault.create({
    submitId,
    title: OFFER_FOLDER,
    description: "Angebote als PDF, so wie der Kunde sie bekommen hat.",
    order: Math.floor(last?.order ?? 0) + 1,
    visibility: "private",
    members,
  });
  return created._id;
}

/** Makes and stores the PDF of a released offer, if it has none yet. */
export async function storeOfferPdf(
  offer: Offer,
  {
    origin,
    dbUserId,
    customerId,
  }: { origin: string; dbUserId: string; customerId: string | null }
): Promise<Offer> {
  if (offer.pdf || !isReleased(offer)) return offer;
  const { submitId } = offer;
  const name = offerFilename({
    number: offer.number,
    version: offer.release.version,
  });
  const bytes = await renderOfferPdf(offer, origin);
  const file = await store(submitId, name, bytes);
  const vaultId = await offerFolder(
    submitId,
    [dbUserId, customerId].filter((id): id is string => !!id)
  );
  const asset = await Asset.create({
    createdByUserId: dbUserId,
    submitId,
    vaultId,
    description: offer.content.title,
    asset: file,
  });
  return notePdf(
    { submitId, offerId: offer._id },
    { assetId: String(asset._id), filePath: file.filePath, name }
  );
}

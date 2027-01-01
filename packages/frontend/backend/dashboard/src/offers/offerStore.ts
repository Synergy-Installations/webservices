/**
 * Reads and writes offers. Server only. Every write names the state it
 * expects in its filter, so two people at once cannot undo each other; what
 * may be done says offer.ts and platform/release.ts.
 */
import mongoose, { Types } from "mongoose";
import OfferModel, { OfferInterface } from "../db/models/offer";
import OfferCounter from "../db/models/offerCounter";
import { dbConnect } from "../db/utils/mongodb";
import { todayInVienna } from "../platform/inputs";
import { ownDocumentId } from "../platform/perCompany";
import {
  Author,
  editDraft,
  markSent,
  newDraft,
  nextVersion,
  onlyDraft,
  Release,
  releaseDraft,
  ReleaseResult,
  withdraw,
} from "../platform/release";
import {
  AnswerInput,
  dayAfter,
  formatOfferNumber,
  isReleased,
  Offer,
  OfferContent,
  offerYear,
  releaseProblems,
} from "./offer";
import type { PriceCheckResult } from "./priceCheck";

/** A sentence for the user, with the status of the answer. */
export class OfferError extends Error {
  constructor(
    message: string,
    readonly status = 409
  ) {
    super(message);
    this.name = "OfferError";
  }
}

const GONE = () =>
  new OfferError("Dieses Angebot gibt es nicht mehr. Bitte neu laden.", 404);
const CHANGED = () =>
  new OfferError(
    "Das Angebot hat sich inzwischen geändert. Bitte neu laden und noch einmal versuchen."
  );

const released = (result: ReleaseResult): Release => {
  if ("error" in result) throw new OfferError(result.error);
  return result.release;
};

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const toOffer = (doc: OfferInterface): Offer => ({
  _id: String(doc._id),
  submitId: String(doc.submitId),
  seriesId: String(doc.seriesId),
  number: doc.number ?? null,
  release: plain(doc.release),
  content: plain(doc.content),
  priceCheck: doc.priceCheck ?? null,
  onHoldSince: doc.onHoldSince ?? null,
  answer: doc.answer ? plain(doc.answer) : null,
  pdf: doc.pdf
    ? {
        assetId: String(doc.pdf.assetId),
        filePath: doc.pdf.filePath,
        name: doc.pdf.name,
      }
    : null,
  sentTo: doc.sentTo ?? null,
  revision: doc.revision ?? 0,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

/** An offer of this Anfrage; ids of other Anfragen find nothing. */
interface OfferKey {
  submitId: string;
  offerId: string;
}
const keyOf = ({ submitId, offerId }: OfferKey) => ({
  _id: new Types.ObjectId(offerId),
  submitId: new Types.ObjectId(submitId),
});

/** All versions, the newest first. */
export async function offersOfSubmit(submitId: string): Promise<Offer[]> {
  await dbConnect();
  const docs = await OfferModel.find({ submitId })
    .sort({ createdAt: -1 })
    .lean<OfferInterface[]>();
  return docs.map(toOffer);
}

export async function findOffer(key: OfferKey): Promise<Offer> {
  await dbConnect();
  const doc = await OfferModel.findOne(keyOf(key)).lean<OfferInterface>();
  if (!doc) throw GONE();
  return toOffer(doc);
}

/** For the menu page „Angebote“, the last changed first. */
export async function listOffers(): Promise<Offer[]> {
  await dbConnect();
  const docs = await OfferModel.find({})
    .sort({ updatedAt: -1 })
    .limit(2_000)
    .lean<OfferInterface[]>();
  return docs.map(toOffer);
}

/** The accepted offer of an Anfrage; the newest if there are several. */
export async function acceptedOffer(submitId: string): Promise<Offer | null> {
  await dbConnect();
  const doc = await OfferModel.findOne({ submitId, "answer.accepted": true })
    .sort({ "answer.at": -1 })
    .lean<OfferInterface>();
  return doc ? toOffer(doc) : null;
}

/** What the last released offer says about the payment, for the next one. */
export async function lastPaymentText(): Promise<string> {
  await dbConnect();
  const doc = await OfferModel.findOne(
    {
      "release.released": { $ne: null },
      "content.texts.payment": { $gt: "" },
    },
    "content.texts.payment"
  )
    .sort({ "release.released.at": -1 })
    .lean<{ content: { texts: { payment: string } } }>();
  return doc?.content.texts.payment ?? "";
}

export async function createOffer(
  submitId: string,
  content: OfferContent,
  by: Author,
  /** The same one when it is made again: then it is there already. */
  id?: string
): Promise<Offer> {
  await dbConnect();
  const made = id
    ? await OfferModel.findOne({ _id: id, submitId }).lean<OfferInterface>()
    : null;
  if (made) return toOffer(made);
  const doc = await OfferModel.create({
    ...(id ? { _id: new Types.ObjectId(id) } : {}),
    submitId,
    seriesId: new Types.ObjectId(),
    number: null,
    release: newDraft(by),
    content,
  });
  return toOffer(doc.toObject());
}

async function update(
  filter: Record<string, unknown>,
  set: Record<string, unknown>
): Promise<Offer | null> {
  const doc = await OfferModel.findOneAndUpdate(
    filter,
    { $set: set, $inc: { revision: 1 } },
    { new: true, runValidators: true }
  ).lean<OfferInterface>();
  return doc ? toOffer(doc) : null;
}

/** Saves a draft; refused if somebody else saved in the meantime. */
export async function saveDraft(
  key: OfferKey,
  revision: number,
  content: OfferContent,
  by: Author
): Promise<Offer> {
  const before = await findOffer(key);
  if (before.revision !== revision) throw CHANGED();
  const saved = await update(
    { ...keyOf(key), ...onlyDraft, revision },
    { content, release: released(editDraft(before.release, by)) }
  );
  if (!saved) throw CHANGED();
  return saved;
}

/** Only what has never left the house. */
export async function deleteDraft(key: OfferKey): Promise<Offer> {
  await dbConnect();
  const doc = await OfferModel.findOneAndDelete({
    ...keyOf(key),
    ...onlyDraft,
  }).lean<OfferInterface>();
  if (!doc) {
    throw new OfferError("Löschen lässt sich nur ein Entwurf.");
  }
  return toOffer(doc);
}

async function inTransaction<T>(
  work: (session: mongoose.ClientSession) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
}

/**
 * Releases a draft. The number, the release and the end of the version
 * before happen together or not at all: an error leaves no gap.
 */
export async function releaseOffer(
  key: OfferKey,
  revision: number,
  {
    by,
    needsSecondPerson,
    priceCheck,
    now = new Date(),
  }: {
    by: Author;
    needsSecondPerson: boolean;
    priceCheck: PriceCheckResult | null;
    now?: Date;
  }
): Promise<{ before: Offer; offer: Offer; withdrawn: Offer[] }> {
  await dbConnect();
  const year = offerYear(now);
  const counterId = ownDocumentId(`offers-${year}`);
  // Outside: two first offers of a year at once must not both create it.
  await OfferCounter.updateOne(
    { _id: counterId },
    { $setOnInsert: { value: 0 } },
    { upsert: true }
  );
  return inTransaction(async (session) => {
    const doc = await OfferModel.findOne(keyOf(key))
      .session(session)
      .lean<OfferInterface>();
    if (!doc) throw GONE();
    const before = toOffer(doc);
    if (before.revision !== revision) throw CHANGED();
    const problems = releaseProblems(before.content, todayInVienna(now));
    if (problems.length) throw new OfferError(problems.join(" "), 400);
    const release = released(
      releaseDraft(before.release, by, needsSecondPerson, now)
    );

    const older = await OfferModel.find({
      seriesId: doc.seriesId,
      _id: { $ne: doc._id },
      "release.state": { $in: ["released", "sent"] },
    })
      .session(session)
      .lean<OfferInterface[]>();
    const withdrawn: Offer[] = [];
    for (const old of older) {
      if (old.answer?.accepted) {
        throw new OfferError(
          `Der Kunde hat Fassung ${old.release.version} schon angenommen.`
        );
      }
      const gone = await OfferModel.findOneAndUpdate(
        { _id: old._id },
        {
          $set: { release: released(withdraw(plain(old.release), by, now)) },
          $inc: { revision: 1 },
        },
        { new: true, session }
      ).lean<OfferInterface>();
      if (gone) withdrawn.push(toOffer(gone));
    }

    let { number } = before;
    if (!number) {
      const counter = await OfferCounter.findOneAndUpdate(
        { _id: counterId },
        { $inc: { value: 1 } },
        { new: true, session }
      ).lean<{ value: number }>();
      if (!counter) throw new Error("The offer counter is gone");
      number = formatOfferNumber(year, counter.value);
    }
    const saved = await OfferModel.findOneAndUpdate(
      { _id: doc._id, ...onlyDraft, revision },
      {
        $set: { number, release, priceCheck, onHoldSince: null },
        $inc: { revision: 1 },
      },
      { new: true, session }
    ).lean<OfferInterface>();
    if (!saved) throw CHANGED();
    return { before, offer: toOffer(saved), withdrawn };
  });
}

/** How long a mail may take before another try is allowed. */
const SENDING_MS = 2 * 60_000;

/** Reserves the sending for this request; two clicks send one mail. */
export async function startSending(
  key: OfferKey,
  now: Date = new Date()
): Promise<Offer> {
  const offer = await findOffer(key);
  if (offer.release.state !== "released") {
    throw new OfferError(
      offer.release.state === "sent"
        ? "Das Angebot ist schon gesendet."
        : "Zuerst freigeben, dann senden."
    );
  }
  const doc = await OfferModel.findOneAndUpdate(
    {
      ...keyOf(key),
      "release.state": "released",
      $or: [
        { sendingSince: null },
        { sendingSince: { $lt: new Date(now.getTime() - SENDING_MS) } },
      ],
    },
    { $set: { sendingSince: now } },
    { new: true }
  ).lean<OfferInterface>();
  if (!doc) throw new OfferError("Das Angebot wird gerade gesendet.");
  return toOffer(doc);
}

export async function stopSending(key: OfferKey): Promise<void> {
  await OfferModel.updateOne(keyOf(key), { $set: { sendingSince: null } });
}

/** Notes that it went out; `sentTo` is null if not by our mail. */
export async function noteSent(
  key: OfferKey,
  by: Author,
  sentTo: string | null
): Promise<Offer> {
  const offer = await findOffer(key);
  const saved = await update(
    { ...keyOf(key), "release.state": "released" },
    {
      release: released(markSent(offer.release, by)),
      sentTo,
      sendingSince: null,
    }
  );
  if (!saved) throw CHANGED();
  return saved;
}

export async function notePdf(
  key: OfferKey,
  pdf: NonNullable<Offer["pdf"]>
): Promise<Offer> {
  const doc = await OfferModel.findOneAndUpdate(
    keyOf(key),
    { $set: { pdf } },
    { new: true }
  ).lean<OfferInterface>();
  if (!doc) throw GONE();
  return toOffer(doc);
}

export async function withdrawOffer(key: OfferKey, by: Author): Promise<Offer> {
  const offer = await findOffer(key);
  if (offer.answer) {
    throw new OfferError(
      offer.answer.accepted
        ? "Das Angebot ist schon angenommen."
        : "Der Kunde hat schon abgelehnt."
    );
  }
  const saved = await update(
    {
      ...keyOf(key),
      "release.state": { $in: ["released", "sent"] },
      answer: null,
    },
    { release: released(withdraw(offer.release, by)) }
  );
  if (!saved) throw CHANGED();
  return saved;
}

/** „Auf Eis“ and back; the customer cannot accept it meanwhile. */
export async function setOnHold(key: OfferKey, hold: boolean): Promise<Offer> {
  await dbConnect();
  const saved = await update(
    { ...keyOf(key), answer: null, "release.state": { $ne: "withdrawn" } },
    { onHoldSince: hold ? new Date() : null }
  );
  if (!saved) {
    throw new OfferError("Das geht nur, solange das Angebot offen ist.");
  }
  return saved;
}

/** The content for another version or copy: valid again from today on. */
const renewed = (
  content: OfferContent,
  validDays: number,
  today: string
): OfferContent => ({
  ...content,
  validUntil: dayAfter(today, validDays),
});

/** A draft with the same content; the old version counts until its release. */
export async function startVersion(
  key: OfferKey,
  by: Author,
  validDays: number
): Promise<Offer> {
  const offer = await findOffer(key);
  if (offer.answer?.accepted) {
    throw new OfferError(
      "Das Angebot ist angenommen. Für eine Änderung bitte eine Kopie anlegen."
    );
  }
  const newest = await OfferModel.findOne({ seriesId: offer.seriesId })
    .sort({ "release.version": -1 })
    .lean<OfferInterface>();
  if (!newest) throw GONE();
  const hasDraft = () =>
    new OfferError(
      "Es gibt schon einen Entwurf für die nächste Fassung. Bitte dort weiterarbeiten."
    );
  if (newest.release.state === "draft") throw hasDraft();
  try {
    const doc = await OfferModel.create({
      submitId: offer.submitId,
      seriesId: offer.seriesId,
      number: offer.number,
      release: released(nextVersion(plain(newest.release), by)),
      content: renewed(offer.content, validDays, todayInVienna()),
    });
    return toOffer(doc.toObject());
  } catch (error) {
    // Somebody else was faster (unique version).
    if ((error as { code?: unknown }).code === 11000) throw hasDraft();
    throw error;
  }
}

/** Another offer with the same content, e.g. for a second variant. */
export async function copyOffer(
  key: OfferKey,
  by: Author,
  validDays: number
): Promise<Offer> {
  const { submitId, content } = await findOffer(key);
  return createOffer(
    submitId,
    renewed(content, validDays, todayInVienna()),
    by
  );
}

/**
 * Stores the answer of the customer, exactly once: whoever comes second
 * finds nothing to change. Online only what `canAnswerOnline` allows; the
 * office may also enter an answer to an expired offer.
 */
export async function answerOffer(
  key: OfferKey,
  { accepted, name, reason, version }: AnswerInput,
  { online, byUserId }: { online: boolean; byUserId: string },
  now: Date = new Date()
): Promise<Offer> {
  await dbConnect();
  const saved = await update(
    {
      ...keyOf(key),
      answer: null,
      "release.state": { $in: ["released", "sent"] },
      "release.version": version,
      ...(online
        ? {
            onHoldSince: null,
            "content.kind": "detail",
            "content.validUntil": { $gte: todayInVienna(now) },
          }
        : {}),
    },
    {
      answer: { accepted, name, reason, at: now, online, version, byUserId },
      onHoldSince: null,
    }
  );
  if (saved) return saved;

  const offer = await findOffer(key);
  if (offer.answer) {
    throw new OfferError(
      offer.answer.accepted
        ? "Das Angebot ist schon angenommen."
        : "Das Angebot ist schon abgelehnt."
    );
  }
  if (!isReleased(offer) || offer.release.version !== version) {
    throw new OfferError(
      "Diese Fassung gilt nicht mehr. Bitte die Seite neu laden."
    );
  }
  throw new OfferError(
    offer.content.validUntil < todayInVienna(now)
      ? "Das Angebot ist abgelaufen. Bitte melden Sie sich bei uns."
      : "Dieses Angebot lässt sich hier nicht annehmen. Bitte melden Sie sich bei uns."
  );
}

/** Takes back what the office entered by mistake, never what a customer did. */
export async function clearAnswer(key: OfferKey): Promise<Offer> {
  await dbConnect();
  const saved = await update(
    { ...keyOf(key), "answer.online": false },
    { answer: null }
  );
  if (!saved) {
    throw new OfferError(
      "Zurücknehmen lässt sich nur, was das Büro eingetragen hat."
    );
  }
  return saved;
}

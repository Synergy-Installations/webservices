/** Reads and writes requests to dealers. Server only. */
import { Types } from "mongoose";
import ArticleModel, { ArticleInterface } from "../db/models/article";
import MaterialRequestModel, {
  MaterialRequestInterface,
} from "../db/models/materialRequest";
import PartnerModel, { PartnerInterface } from "../db/models/partner";
import { dbConnect } from "../db/utils/mongodb";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import {
  Author,
  editDraft,
  markSent,
  newDraft,
  onlyDraft,
  Release,
  releaseDraft,
  ReleaseResult,
} from "../platform/release";
import { companyIdentity } from "../platform/companyIdentity";
import { PurchasePrice, withPrice } from "./article";
import type { GoodsGroup } from "./groups";
import {
  answerSource,
  buildRequestMail,
  MaterialRequest,
  RequestAnswer,
  RequestLine,
  RequestText,
  ownRequestText,
  standardText,
} from "./materialRequest";
import { ownText } from "../builder/ownText";

/** A sentence for the user, with the status of the answer. */
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status = 409
  ) {
    super(message);
    this.name = "RequestError";
  }
}

const GONE = () =>
  new RequestError("Diese Anfrage gibt es nicht mehr. Bitte neu laden.", 404);
const CHANGED = () =>
  new RequestError(
    "Die Anfrage hat sich inzwischen geändert. Bitte neu laden und noch einmal versuchen."
  );

const ok = (result: ReleaseResult): Release => {
  if ("error" in result) throw new RequestError(result.error);
  return result.release;
};

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const toRequest = (doc: MaterialRequestInterface): MaterialRequest => ({
  _id: String(doc._id),
  submitId: String(doc.submitId),
  partnerId: String(doc.partnerId),
  partnerName: doc.partnerName,
  channel: doc.channel,
  email: doc.email ?? "",
  link: doc.link ?? "",
  phone: doc.phone ?? "",
  lines: plain(doc.lines),
  text: plain(doc.text),
  release: plain(doc.release),
  answer: doc.answer ? plain(doc.answer) : null,
  revision: doc.revision ?? 0,
  createdAt: doc.createdAt,
});

interface RequestKey {
  submitId: string;
  requestId: string;
}
const keyOf = ({ submitId, requestId }: RequestKey) => ({
  _id: new Types.ObjectId(requestId),
  submitId: new Types.ObjectId(submitId),
});

export async function requestsOfSubmit(
  submitId: string
): Promise<MaterialRequest[]> {
  await dbConnect();
  const docs = await MaterialRequestModel.find({ submitId })
    .sort({ createdAt: -1, partnerName: 1 })
    .lean<MaterialRequestInterface[]>();
  return docs.map(toRequest);
}

export async function findRequest(key: RequestKey): Promise<MaterialRequest> {
  await dbConnect();
  const doc = await MaterialRequestModel.findOne(
    keyOf(key)
  ).lean<MaterialRequestInterface>();
  if (!doc) throw GONE();
  return toRequest(doc);
}

/** One draft per dealer. */
export async function createRequests(
  submitId: string,
  { lines, partnerIds }: { lines: RequestLine[]; partnerIds: string[] },
  by: Author
): Promise<MaterialRequest[]> {
  await dbConnect();
  const partners = await PartnerModel.find({
    _id: { $in: partnerIds },
    active: true,
  }).lean<PartnerInterface[]>();
  if (partners.length !== partnerIds.length) {
    throw new RequestError(
      "Einen der Händler gibt es nicht mehr. Bitte neu wählen.",
      400
    );
  }
  const own = await ownText("materialRequest");
  const text = own
    ? ownRequestText(own, lines.length)
    : standardText(lines.length);
  const docs = await MaterialRequestModel.create(
    partners.map((partner) => ({
      submitId,
      partnerId: partner._id,
      partnerName: partner.name,
      channel: partner.requestChannel,
      email: partner.email,
      link: partner.link,
      phone: partner.phone,
      lines,
      text,
      release: newDraft(by),
    }))
  );
  return docs.map((doc: { toObject: () => MaterialRequestInterface }) =>
    toRequest(doc.toObject())
  );
}

async function update(
  filter: Record<string, unknown>,
  set: Record<string, unknown>
): Promise<MaterialRequest> {
  const doc = await MaterialRequestModel.findOneAndUpdate(
    filter,
    { $set: set, $inc: { revision: 1 } },
    { new: true, runValidators: true }
  ).lean<MaterialRequestInterface>();
  if (!doc) throw CHANGED();
  return toRequest(doc);
}

export async function saveRequest(
  key: RequestKey,
  revision: number,
  content: { lines: RequestLine[]; text: RequestText },
  by: Author
): Promise<MaterialRequest> {
  const { release } = await findRequest(key);
  return update(
    { ...keyOf(key), ...onlyDraft, revision },
    { ...content, release: ok(editDraft(release, by)) }
  );
}

/** Before it went out; afterwards it stays as a record. */
export async function deleteRequest(key: RequestKey): Promise<MaterialRequest> {
  await dbConnect();
  const doc = await MaterialRequestModel.findOneAndDelete({
    ...keyOf(key),
    "release.state": { $in: ["draft", "released"] },
    sendingSince: null,
    answer: null,
  }).lean<MaterialRequestInterface>();
  if (!doc) {
    throw new RequestError("Löschen lässt sich nur, was noch nicht weg ist.");
  }
  return toRequest(doc);
}

export async function releaseRequest(
  key: RequestKey,
  revision: number,
  by: Author,
  needsSecondPerson: boolean
): Promise<MaterialRequest> {
  const { release } = await findRequest(key);
  return update(
    { ...keyOf(key), ...onlyDraft, revision },
    { release: ok(releaseDraft(release, by, needsSecondPerson)) }
  );
}

const SENDING_MS = 2 * 60_000;

/** Sends the mail and notes it; two clicks send one mail. */
export async function sendRequest(
  key: RequestKey,
  by: Author
): Promise<MaterialRequest> {
  const request = await findRequest(key);
  const sent = ok(markSent(request.release, by));
  if (request.channel !== "email" || !request.email) {
    throw new RequestError(
      "Dieser Händler wird nicht per E-Mail angefragt.",
      400
    );
  }
  const now = new Date();
  const reserved = await MaterialRequestModel.findOneAndUpdate(
    {
      ...keyOf(key),
      "release.state": "released",
      $or: [
        { sendingSince: null },
        { sendingSince: { $lt: new Date(now.getTime() - SENDING_MS) } },
      ],
    },
    { $set: { sendingSince: now } }
  );
  if (!reserved) throw new RequestError("Die Anfrage wird gerade gesendet.");
  try {
    await sendDashboardMail(
      request.email,
      buildRequestMail(request, (await companyIdentity()).name)
    );
  } catch (error) {
    console.error("MATERIAL_REQUEST_MAIL_FAILED", error);
    await MaterialRequestModel.updateOne(keyOf(key), {
      $set: { sendingSince: null },
    });
    throw new RequestError(
      "Die E-Mail ließ sich nicht senden. Die Anfrage ist freigegeben, bitte noch einmal senden.",
      503
    );
  }
  return update(
    { ...keyOf(key), "release.state": "released" },
    { release: sent, sendingSince: null }
  );
}

/** Asked through the portal or on the phone. */
export async function noteRequested(
  key: RequestKey,
  by: Author
): Promise<MaterialRequest> {
  const { release } = await findRequest(key);
  return update(
    { ...keyOf(key), "release.state": "released" },
    { release: ok(markSent(release, by)) }
  );
}

/** Warengruppe of a new article if the line has none. */
const NO_GOODS: GoodsGroup = "other";

/**
 * Stores the answer and enters its prices with their source. An article of
 * this dealer gets the new price; what the dealer has not had so far becomes
 * a new article, so that the calculation can use it at once.
 */
export async function answerRequest(
  key: RequestKey,
  answer: RequestAnswer
): Promise<{ request: MaterialRequest; pricesEntered: number }> {
  const before = await findRequest(key);
  if (before.release.state !== "sent") {
    throw new RequestError(
      "Antworten lassen sich erst eintragen, wenn die Anfrage gesendet ist."
    );
  }
  const request = await update(
    { ...keyOf(key), "release.state": "sent" },
    { answer }
  );
  const provenance = {
    source: answerSource(request.partnerName),
    assumed: false,
    asOf: answer.asOf,
  };
  let pricesEntered = 0;
  for (const line of request.lines) {
    const cents = answer.prices[line.id];
    if (cents === undefined) continue;
    const price: PurchasePrice = { cents, ...provenance };
    const original = line.articleId
      ? await ArticleModel.findOne({
          _id: line.articleId,
        }).lean<ArticleInterface>()
      : null;
    const own =
      original && String(original.partnerId) === request.partnerId
        ? original
        : await ArticleModel.findOne({
            partnerId: request.partnerId,
            name: line.name,
            unit: line.unit,
          }).lean<ArticleInterface>();
    if (!own) {
      await ArticleModel.create({
        partnerId: request.partnerId,
        number: "",
        name: line.name,
        group: line.group,
        goodsGroup: original?.goodsGroup ?? NO_GOODS,
        unit: line.unit,
        roofTypes: original?.roofTypes ?? [],
        price,
        earlierPrices: [],
        active: true,
      });
      pricesEntered += 1;
      continue;
    }
    const prices = withPrice(
      { price: own.price ?? null, earlierPrices: own.earlierPrices ?? [] },
      price
    );
    // A price from a later day is not replaced by an older answer.
    if (!prices || (own.price && own.price.asOf > price.asOf)) continue;
    const saved = await ArticleModel.updateOne(
      { _id: own._id, updatedAt: own.updatedAt },
      { $set: { ...prices, active: true } }
    );
    pricesEntered += saved.modifiedCount;
  }
  return { request, pricesEntered };
}

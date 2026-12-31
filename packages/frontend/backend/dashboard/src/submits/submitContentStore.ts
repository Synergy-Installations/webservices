/** Counts what is in an Anfrage, before it is deleted. Server only. */
import Booking from "../db/models/booking";
import Chat from "../db/models/chat";
import Message from "../db/models/message";
import OfferModel from "../db/models/offer";
import Step from "../db/models/step";
import { readProjectFiles } from "../documents/projectFileStore";
import type { SubmitContents } from "./submitContents";

/** Every step and file, whoever may see it: only for those who may delete. */
export async function countContents(submitId: string): Promise<SubmitContents> {
  const [steps, chats, offers, files, messages, booking] = await Promise.all([
    Step.countDocuments({ submitId }),
    Chat.countDocuments({ submitId }),
    OfferModel.countDocuments({ submitId }),
    readProjectFiles(submitId),
    Message.find({ submitId, "assets.0": { $exists: true } }, "assets").lean<
      { assets?: unknown[] | null }[]
    >(),
    Booking.exists({ inquiryId: submitId, status: "confirmed" }),
  ]);
  return {
    steps,
    chats,
    offers,
    files:
      files.filter(({ kind }) => kind !== "answers").length +
      messages.reduce((sum, { assets }) => sum + (assets?.length ?? 0), 0),
    hasBooking: booking !== null,
  };
}

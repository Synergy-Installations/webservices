import { Document, Schema } from "mongoose";
import { ownDocumentId } from "../../platform/perCompany";
import { defineModel } from "../utils/defineModel";

/**
 * A background job that sends a mail did its work for a day. Written before
 * the mail goes out: the id lets it happen once, even if the job runs twice.
 * Goes by itself after a month.
 */
export interface JobRunInterface extends Document<string> {
  /** „weekly-check:2027-03-01“, for another company with its id behind */
  _id: string;
  createdAt: Date;
}

const JobRunSchema = new Schema<JobRunInterface>({
  _id: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});

JobRunSchema.index({ createdAt: 1 }, { expireAfterSeconds: 31 * 24 * 60 * 60 });

const JobRun = defineModel<JobRunInterface>("JobRun", "company", JobRunSchema);
export default JobRun;

/** true only for the first one who asks. */
export async function isFirstRun(job: string, day: string): Promise<boolean> {
  try {
    await JobRun.create({ _id: ownDocumentId(`${job}:${day}`) });
    return true;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) return false;
    throw error;
  }
}

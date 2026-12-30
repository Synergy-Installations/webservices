/** The Prüfliste out of the database, and its weekly mail. Server only. */
import CheckNoteModel from "../db/models/checkNote";
import { isFirstRun } from "../db/models/jobRun";
import { dbConnect } from "../db/utils/mongodb";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { weeklyCheckMail } from "../helper/api/email/officeMails";
import { listArticles } from "../material/articleStore";
import { readFeatures } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { TENANT_ID } from "../platform/tenant";
import { officeAddress } from "./officeAddress";
import { loadProjects } from "./projects";
import {
  buildCheck,
  CheckEntry,
  CheckNote,
  HiddenEntry,
  splitByNotes,
  weekdayOf,
} from "./weeklyCheck";

export interface WeeklyCheck {
  open: CheckEntry[];
  hidden: HiddenEntry[];
}

export async function loadWeeklyCheck({
  readable,
  withPrices,
  today = todayInVienna(),
}: {
  /** Mongo filter for the Anfragen the user may read; {}: all. */
  readable: Record<string, unknown>;
  withPrices: boolean;
  today?: string;
}): Promise<WeeklyCheck> {
  await dbConnect();
  const { weeklyCheck, offers, dealers } = await readFeatures();
  const [projects, articles, notes] = await Promise.all([
    loadProjects(readable),
    withPrices && dealers.active ? listArticles() : [],
    CheckNoteModel.find({ tenantId: TENANT_ID }).lean<CheckNote[]>(),
  ]);
  const entries = buildCheck(
    { projects, articles, withOffers: withPrices && offers.active },
    {
      today,
      unchangedDays: (weeklyCheck.config as { unchangedDays: number })
        .unchangedDays,
      priceMaxAgeDays: (dealers.config as { priceMaxAgeDays: number })
        .priceMaxAgeDays,
    }
  );
  return splitByNotes(entries, notes, today);
}

export async function saveCheckNote(
  note: CheckNote,
  submitId: string | null,
  by: string
): Promise<void> {
  await dbConnect();
  await CheckNoteModel.updateOne(
    { tenantId: TENANT_ID, key: note.key },
    { $set: { ...note, submitId, by, at: new Date() } },
    { upsert: true, runValidators: true }
  );
}

export async function deleteCheckNote(key: string): Promise<void> {
  await dbConnect();
  await CheckNoteModel.deleteOne({ tenantId: TENANT_ID, key });
}

export type CheckMailResult =
  | { sent: true; entries: number }
  | { sent: false; reason: "off" | "otherDay" | "nothingOpen" | "sentBefore" };

/** Every day at the same time; sends only on the day of the settings. */
export async function sendWeeklyCheck({
  origin,
  now = new Date(),
}: {
  origin: string;
  now?: Date;
}): Promise<CheckMailResult> {
  await dbConnect();
  // Read directly: if the database does not answer, nothing is sent.
  const { active, config } = (await readFeatures()).weeklyCheck;
  if (!active) return { sent: false, reason: "off" };
  const { weekday, recipient } = config as {
    weekday: string;
    recipient: string;
  };
  const today = todayInVienna(now);
  if (weekdayOf(today) !== weekday) return { sent: false, reason: "otherDay" };
  const { open } = await loadWeeklyCheck({
    readable: {},
    withPrices: true,
    today,
  });
  if (!open.length) return { sent: false, reason: "nothingOpen" };
  if (!(await isFirstRun("weekly-check", today))) {
    return { sent: false, reason: "sentBefore" };
  }
  await sendDashboardMail(
    await officeAddress(recipient),
    weeklyCheckMail(open, origin)
  );
  return { sent: true, entries: open.length };
}

/**
 * Availability and qualifications of the company of the frame. Server only.
 * Other companies see of it what `visibleDays` and `visibleQualifications`
 * give, and only the routes that checked they work together call these.
 */
import Booking from "../db/models/booking";
import CompanyAvailability, {
  AVAILABILITY_ID,
} from "../db/models/companyAvailability";
import Qualification, {
  type QualificationInterface,
} from "../db/models/qualification";
import { dbConnect } from "../db/utils/mongodb";
import { featureConfig } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { ownDocumentId } from "../platform/perCompany";
import { activeBookings } from "../scheduling/bookingState";
import {
  type Availability,
  type Busy,
  daysBetween,
  type DayState,
  dayState,
  NO_AVAILABILITY,
  parseAvailability,
} from "./availability";
import { jobsOfCompany } from "./guestJobs";
import type { QualificationKind } from "./guestRules";
import {
  type QualificationView,
  type Validity,
  validityOfKind,
} from "./qualifications";

export async function loadAvailability(): Promise<Availability> {
  await dbConnect();
  const stored = await CompanyAvailability.findById(
    ownDocumentId(AVAILABILITY_ID)
  ).lean();
  const parsed = parseAvailability(stored);
  return "value" in parsed ? parsed.value : NO_AVAILABILITY;
}

export async function saveAvailability(value: Availability): Promise<void> {
  await dbConnect();
  await CompanyAvailability.updateOne(
    { _id: ownDocumentId(AVAILABILITY_ID) },
    { $set: { ...value, updatedAt: new Date() } },
    { upsert: true }
  );
}

export interface OwnBooking {
  id: string;
  submitId: string;
  from: string;
  to: string;
  name: string;
  teams: number;
}

export async function bookingsBetween(
  from: string,
  to: string
): Promise<OwnBooking[]> {
  await dbConnect();
  const bookings = await Booking.find(
    { ...activeBookings(), startDate: { $lte: to }, endDate: { $gte: from } },
    "inquiryId startDate endDate customerName teamIds"
  ).lean<any[]>();
  return bookings.map((booking) => ({
    id: String(booking._id),
    submitId: String(booking.inquiryId),
    from: booking.startDate,
    to: booking.endDate,
    name: booking.customerName ?? "",
    teams: (booking.teamIds ?? []).length,
  }));
}

async function busyBetween(from: string, to: string): Promise<Busy[]> {
  const [bookings, jobs] = await Promise.all([
    bookingsBetween(from, to),
    jobsOfCompany([], ["accepted"]),
  ]);
  return [
    ...bookings.map((booking) => ({ ...booking, people: booking.teams })),
    ...jobs
      .filter((job) => job.from <= to && job.to >= from)
      .map((job) => ({
        from: job.from,
        to: job.to,
        people: job.people.length,
      })),
  ];
}

export async function dayStates(
  from: string,
  to: string,
  availability?: Availability
): Promise<{ day: string; state: DayState }[]> {
  const [known, busy] = await Promise.all([
    availability ?? loadAvailability(),
    busyBetween(from, to),
  ]);
  return daysBetween(from, to).map((day) => ({
    day,
    state: dayState(known, busy, day),
  }));
}

/** For companies it works with: nothing unless it allows that. */
export async function visibleDays(
  from: string,
  to: string
): Promise<{ day: string; state: DayState }[] | null> {
  const availability = await loadAvailability();
  return availability.isShared ? dayStates(from, to, availability) : null;
}

/* Qualifications ---------------------------------------------------- */

const VIEW = "kind name validUntil file.name";

export async function listQualifications(): Promise<QualificationView[]> {
  await dbConnect();
  const list = await Qualification.find({}, VIEW)
    .sort({ kind: 1, name: 1 })
    .lean<QualificationInterface[]>();
  return list.map(({ _id, kind, name, validUntil, file }) => ({
    id: String(_id),
    kind,
    name,
    validUntil: validUntil ?? null,
    fileName: file?.name ?? null,
  }));
}

/** From when on something runs out „bald“; also when the reminder comes. */
export const soonDays = async (): Promise<number> =>
  (await featureConfig("guestCompanies")).remindDays;

/** What another company learns: valid or not, for each kind it asks for. */
export async function visibleQualifications(
  kinds: readonly QualificationKind[]
): Promise<{ kind: QualificationKind; state: Validity }[]> {
  if (!kinds.length) return [];
  const [list, days] = await Promise.all([listQualifications(), soonDays()]);
  const today = todayInVienna();
  return kinds.map((kind) => ({
    kind,
    state: validityOfKind(list, kind, today, days),
  }));
}

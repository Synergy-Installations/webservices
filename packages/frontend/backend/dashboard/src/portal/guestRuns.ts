/**
 * Once a day for each company: jobs whose time is long over end by
 * themselves, and a mail before a licence, insurance or course runs out.
 * Server only, started by trigger/guestCompanies.ts. Logs carry numbers only.
 */
import { RULE_ACTOR_ID } from "../auth/audit";
import GuestAssignment from "../db/models/guestAssignment";
import Qualification, {
  type QualificationInterface,
} from "../db/models/qualification";
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { companyIdentity } from "../platform/companyIdentity";
import { featureConfig } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { endJob, GuestProblem, type StoredAssignment } from "./assignmentStore";
import { nextDay } from "./availability";
import { tellOtherSide } from "./guestMails";
import { QUALIFICATION_KINDS } from "./guestRules";
import { toRemind, untilText } from "./qualifications";

const ACTOR = { userId: "guest-companies", dbUserId: RULE_ACTOR_ID };

/** `endAfterDays` after the last day; 0 leaves it to the people. */
export async function endOverdueJobs(
  origin: string,
  now = new Date()
): Promise<number> {
  const { endAfterDays } = await featureConfig("guestCompanies");
  if (!endAfterDays) return 0;
  const jobs = await GuestAssignment.find({
    kind: "job",
    state: { $in: ["offered", "accepted"] },
    to: { $lt: nextDay(todayInVienna(now), -endAfterDays) },
  }).lean<StoredAssignment[]>();
  let ended = 0;
  for (const { _id, state } of jobs) {
    try {
      const job = await endJob({ _id }, "owner", ACTOR);
      ended++;
      // An offer nobody took up is not worth a mail.
      if (state === "accepted")
        await tellOtherSide(job, "endedByOwner", origin);
    } catch (error) {
      // Somebody ended it just now.
      if (!(error instanceof GuestProblem)) throw error;
    }
  }
  return ended;
}

/** One mail with everything that runs out soon; each date once. */
export async function remindOfQualifications(
  origin: string,
  now = new Date()
): Promise<number> {
  const today = todayInVienna(now);
  const { remindDays } = await featureConfig("guestCompanies");
  const due = toRemind(
    await Qualification.find(
      { validUntil: { $ne: null } },
      "kind name validUntil remindedFor"
    ).lean<QualificationInterface[]>(),
    today,
    remindDays
  );
  if (!due.length) return 0;
  const { office } = await companyIdentity();
  if (!office) return 0;
  // Marked first: rather no mail than one every day.
  for (const { _id, validUntil } of due) {
    await Qualification.updateOne(
      { _id },
      { $set: { remindedFor: validUntil } }
    );
  }
  await sendDashboardMail(
    office,
    buildDashboardMail(({ t }) => ({
      subject:
        due.length === 1
          ? `${due[0].name} läuft ab`
          : `${due.length} Nachweise laufen ab`,
      paragraphs: [
        "Bitte rechtzeitig erneuern und eintragen. Ihre Auftraggeber sehen, ob etwas fehlt oder abgelaufen ist.",
      ],
      facts: due.map(({ kind, name, validUntil }) => [
        name || QUALIFICATION_KINDS[kind],
        t(untilText(validUntil)),
      ]),
      button: {
        label: "Eintragen",
        url: `${origin}/at-AT/dashboard/einstellungen/verfuegbarkeit`,
      },
    }))
  );
  return due.length;
}

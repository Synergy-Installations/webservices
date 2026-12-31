/**
 * The operator deletes a company for good, after its admins asked for it and
 * did not think again (closingStore.ts). In pieces that fit into a request:
 * whoever asks calls it until it says it is done. Repeating does no harm.
 *
 * What goes and what stays says the list of all collections (dataAreas.ts).
 * The name stays with the invoices and so that nobody else gets the address.
 * Files go at night, only that task has the key (companyFiles.ts). Accounts
 * of people stay: they may belong to other companies. Server only.
 */
import type { AccessContext } from "../auth/access";
import CompanyMember from "../db/models/companyMember";
import CompanyModel from "../db/models/company";
import { dbConnect } from "../db/utils/mongodb";
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { clearCompanyCache } from "../platform/companies";
import { currentCompanyId, runAsCompany } from "../platform/companyContext";
import { formatDay } from "../platform/inputs";
import { isOperatorId } from "../platform/tenant";
import { endJob, GuestProblem } from "../portal/assignmentStore";
import { atOwner, jobsOfCompany } from "../portal/guestJobs";
import { adminAddresses, mailFromOperator } from "./adminMails";
import {
  type DeletionPage,
  isKeptTimeOver,
  isSameName,
  keptUntil,
  whyNoDeletion,
} from "./closing";
import {
  closingView,
  listFor,
  readOwnCompany,
  runningPlan,
  type StoredCompany,
  whatGoes,
} from "./closingStore";
import { DATA_AREAS } from "./dataAreas";
import { listDomains, removeDomain } from "./domainStore";

const inCompany = <T>(companyId: string, work: () => Promise<T>): Promise<T> =>
  runAsCompany(companyId, work, { isBeingDeleted: true });

/** Null: no such company, or SYNERGIE itself. */
export async function deletionPage(
  companyId: string,
  now = new Date()
): Promise<DeletionPage | null> {
  if (isOperatorId(companyId)) return null;
  return runAsCompany(companyId, async () => {
    const company = await readOwnCompany();
    if (!company) return null;
    const { deletion } = company;
    const [closing, whyNot, list] = await Promise.all([
      closingView(company),
      reasonAgainst(company, now),
      listFor(company, now),
    ]);
    return {
      closing,
      whyNot,
      deletion: deletion
        ? {
            startedAt: new Date(deletion.startedAt).toISOString(),
            finishedAt: deletion.finishedAt
              ? new Date(deletion.finishedAt).toISOString()
              : null,
            keptUntil: deletion.keptUntil ?? null,
            areFilesGone: !!deletion.filesGoneAt,
          }
        : null,
      list,
    };
  });
}

const reasonAgainst = async (
  { closing, deletion }: StoredCompany,
  now: Date
): Promise<string | null> =>
  whyNoDeletion(
    {
      closing: closing ?? null,
      deletion: deletion ?? null,
      plan: await runningPlan(),
    },
    now
  );

export type DeletionAnswer =
  | { problem: string; field?: "name" }
  | { isDone: boolean; hasBegun: boolean; name: string };

/** Null: no such company, or SYNERGIE itself. */
export async function deleteCompany(
  companyId: string,
  asked: {
    /** Typed by hand. */
    name: string;
    by: Pick<AccessContext, "userId" | "dbUserId">;
  },
  outside: {
    /** The connection for signing in, at Clerk. In the frame of the company. */
    endSignIn: () => Promise<void>;
  },
  budgetMs: number
): Promise<DeletionAnswer | null> {
  if (isOperatorId(companyId)) return null;
  const until = Date.now() + budgetMs;
  return inCompany(companyId, async () => {
    const company = await readOwnCompany();
    if (!company) return null;
    if (!isSameName(asked.name, company.name)) {
      return {
        problem: "Das ist nicht der Name der Firma.",
        field: "name" as const,
      };
    }
    const now = new Date();
    const problem = await reasonAgainst(company, now);
    if (problem) return { problem };

    const hasBegun = !company.deletion && (await begin(company, now));
    const isTimeOver = isKeptTimeOver(company.deletion?.keptUntil ?? null, now);
    await endJobs(asked.by);
    await outside.endSignIn();
    const domainProblem = await dropDomains();
    if (domainProblem) return { problem: domainProblem };
    // First: from here on nobody of the company gets in any more.
    await CompanyMember.deleteMany({});
    for (const area of DATA_AREAS) {
      if (Date.now() >= until) {
        return { isDone: false, hasBegun, name: company.name };
      }
      const goes = whatGoes(area, isTimeOver);
      if (goes) await area.models[0].deleteMany(goes);
    }
    await finish(now, isTimeOver);
    return { isDone: true, hasBegun, name: company.name };
  });
}

/** Closes it at once and writes to its admins, as long as they are known. */
async function begin(company: StoredCompany, now: Date): Promise<boolean> {
  const addresses = await adminAddresses();
  const { matchedCount } = await CompanyModel.updateOne(
    { _id: currentCompanyId(), closing: { $ne: null }, deletion: null },
    {
      $set: {
        state: "closed",
        deletion: {
          startedAt: now,
          finishedAt: null,
          keptUntil: null,
          filesGoneAt: null,
        },
      },
      $unset: { awaitsRelease: "" },
    }
  );
  clearCompanyCache();
  // Taken back at the last moment, or begun by somebody else.
  if (!matchedCount) throw new Error("COMPANY_NOT_CLOSING");
  try {
    await mailFromOperator(
      addresses,
      buildDashboardMail({
        subject: `„${company.name}“ ist geschlossen`,
        paragraphs: [
          `Wir löschen jetzt die Daten der Firma „${company.name}“, wie Sie es beantragt haben.`,
          `Rechnungen müssen aufbewahrt werden. Sie bleiben bis ${formatDay(keptUntil(now))} gespeichert, sind im Dashboard aber nicht mehr zu sehen.`,
          "Ihr eigenes Konto bleibt bestehen. Sie können es in Ihren persönlichen Einstellungen löschen.",
        ],
      })
    );
  } catch (error) {
    console.error("DELETION_NOTICE_FAILED", error);
  }
  return true;
}

/** What it did for others ends: its people are out of their projects. */
async function endJobs(by: Pick<AccessContext, "userId" | "dbUserId">) {
  for (const job of await jobsOfCompany([], ["offered", "accepted"])) {
    try {
      await atOwner(job, (filter) => endJob(filter, "guest", by));
    } catch (error) {
      // Ended in the same moment.
      if (!(error instanceof GuestProblem)) throw error;
    }
  }
}

/** Frees the own addresses outside as well; what is wrong if that fails. */
async function dropDomains(): Promise<string | null> {
  for (const { id } of await listDomains()) {
    const answer = await removeDomain(id);
    if (answer && "error" in answer) return answer.error;
  }
  return null;
}

/** Only the name, the address and the dates are left of it. */
async function finish(now: Date, isTimeOver: boolean): Promise<void> {
  await dbConnect();
  await CompanyModel.updateOne(
    { _id: currentCompanyId() },
    {
      $set: {
        "deletion.finishedAt": now,
        "deletion.keptUntil": isTimeOver ? null : keptUntil(now),
        // Files of what was deleted now are looked for once more.
        "deletion.filesGoneAt": null,
        domains: [],
        formerSlugs: [],
        look: { logo: "", color: "", accentColor: "" },
        lastActiveAt: null,
        createdBy: null,
      },
      $unset: {
        logoFile: "",
        closing: "",
        signIn: "",
        clerkOrganizationId: "",
      },
    }
  );
  clearCompanyCache();
}

/**
 * Questions to the operator in the database. The company side works in its
 * own frame; the operator looks across all companies, but only at these
 * questions, and answers in the company the stored question belongs to.
 * Server only.
 */
import { Types } from "mongoose";
import { personLabel } from "../auth/invitations";
import HelpRequest, {
  type HelpRequestInterface,
} from "../db/models/helpRequest";
import User from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { buildDashboardMail, typed } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { findCompany } from "../platform/companies";
import { acrossCompanies, runAsCompany } from "../platform/companyContext";
import { companyIdentity, linkOrigin } from "../platform/companyIdentity";
import { isDocumentId } from "../platform/inputs";
import { OPERATOR_ID } from "../platform/tenant";
import { DELETED_ACCOUNT } from "../portal/accountRules";
import { mailFromOperator } from "./adminMails";
import type {
  HelpInboxEntry,
  HelpInput,
  HelpRequestView,
  HelpSide,
  HelpState,
} from "./helpRules";
import { runningSupport } from "./supportStore";
import { say } from "../language/serverLanguage";

const SHOWN = 50;
/** More of them at once nobody works through. */
const INBOX = 200;
/** Between the same two people; then a new question is better. */
const MAX_ENTRIES = 60;

interface Person {
  _id: unknown;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
}

async function peopleOf(
  requests: readonly HelpRequestInterface[]
): Promise<Map<string, Person>> {
  const ids = requests.flatMap(({ askedBy, entries }) => [
    askedBy,
    ...entries.filter(({ side }) => side === "company").map(({ by }) => by),
  ]);
  const users = await User.find(
    { _id: { $in: ids } },
    "firstName lastName emailAddress"
  ).lean<Person[]>();
  return new Map(users.map((user) => [String(user._id), user]));
}

const nameOf = (people: Map<string, Person>, id: unknown): string => {
  const person = people.get(String(id));
  return person ? personLabel(person) : say(DELETED_ACCOUNT);
};

const toView = (
  request: HelpRequestInterface,
  people: Map<string, Person>,
  readerId: string
): HelpRequestView => ({
  id: String(request._id),
  state: request.state,
  lastAt: new Date(request.lastAt).toISOString(),
  entries: request.entries.map(({ side, by, text, at }) => ({
    side,
    name: side === "operator" ? "" : nameOf(people, by),
    text,
    at: new Date(at).toISOString(),
  })),
  isOwn: String(request.askedBy) === readerId,
});

// --- In the company -------------------------------------------------------

/** The own ones; for admins all of the company of the frame. */
export async function ownRequests(
  dbUserId: string,
  isAdmin: boolean
): Promise<HelpRequestView[]> {
  await dbConnect();
  const requests = await HelpRequest.find(
    isAdmin ? {} : { askedBy: new Types.ObjectId(dbUserId) }
  )
    .sort({ lastAt: -1 })
    .limit(SHOWN)
    .lean<HelpRequestInterface[]>();
  const people = await peopleOf(requests);
  return requests.map((request) => toView(request, people, dbUserId));
}

export async function askOperator(
  dbUserId: string,
  { text, page, problem }: HelpInput,
  now = new Date()
): Promise<string> {
  await dbConnect();
  const by = new Types.ObjectId(dbUserId);
  const made = await HelpRequest.create({
    askedBy: by,
    state: "open",
    page,
    problem,
    entries: [{ side: "company", by, text, at: now }],
    lastAt: now,
  });
  return String(made._id);
}

/** One more entry or another state, in the company of the frame. */
async function change(
  filter: Record<string, unknown>,
  {
    text,
    state,
    side,
    by,
  }: { text?: string; state: HelpState; side: HelpSide; by: string },
  now = new Date()
): Promise<HelpRequestInterface | null> {
  return HelpRequest.findOneAndUpdate(
    { ...filter, [`entries.${MAX_ENTRIES}`]: { $exists: false } },
    {
      $set: { state, ...(text ? { lastAt: now } : {}) },
      ...(text
        ? {
            $push: {
              entries: { side, by: new Types.ObjectId(by), text, at: now },
            },
          }
        : {}),
    },
    { new: true }
  ).lean<HelpRequestInterface>();
}

/** Writes more to an own question, or says it is done. Null: not theirs. */
export async function continueRequest(
  id: string,
  dbUserId: string,
  isAdmin: boolean,
  what: { text: string } | { isDone: true }
): Promise<HelpRequestInterface | null> {
  if (!isDocumentId(id)) return null;
  await dbConnect();
  return change(
    {
      _id: id,
      ...(isAdmin ? {} : { askedBy: new Types.ObjectId(dbUserId) }),
    },
    {
      ...("text" in what ? { text: what.text } : {}),
      state: "text" in what ? "open" : "closed",
      side: "company",
      by: dbUserId,
    }
  );
}

// --- For the operator -----------------------------------------------------

/** Questions of every company, the open ones first. */
export async function helpInbox(readerId: string): Promise<HelpInboxEntry[]> {
  await dbConnect();
  const requests = await acrossCompanies("helpRequests", () =>
    HelpRequest.find({})
      .sort({ lastAt: -1 })
      .limit(INBOX)
      .lean<HelpRequestInterface[]>()
  );
  const people = await peopleOf(requests);
  const ids = Array.from(new Set(requests.map(({ tenantId }) => tenantId)));
  const companies = new Map(
    await Promise.all(
      ids.map(
        async (id) =>
          [
            id,
            {
              name: (await findCompany(id))?.name ?? "Gelöschte Firma",
              support: await runAsCompany(id, () => runningSupport()),
            },
          ] as const
      )
    )
  );
  return requests
    .map((request): HelpInboxEntry => {
      const company = companies.get(request.tenantId)!;
      const person = people.get(String(request.askedBy));
      return {
        ...toView(request, people, readerId),
        company: { id: request.tenantId, name: company.name },
        person: {
          name: nameOf(people, request.askedBy),
          emailAddress: person?.emailAddress ?? "",
        },
        page: request.page,
        problem: request.problem,
        support: company.support && {
          level: company.support.level,
          until: company.support.until,
        },
      };
    })
    .sort((a, b) => Number(b.state === "open") - Number(a.state === "open"));
}

/** Answers, or says it is done. Null: no such question. */
export async function answerRequest(
  id: string,
  operatorUserId: string,
  what: { text: string } | { isDone: true },
  requestOrigin: string
): Promise<{ companyId: string } | null> {
  if (!isDocumentId(id)) return null;
  await dbConnect();
  const found = await acrossCompanies("helpRequests", () =>
    HelpRequest.findById(id, "tenantId").lean<{ tenantId: string }>()
  );
  if (!found) return null;
  const { tenantId: companyId } = found;
  return runAsCompany(companyId, async () => {
    const saved = await change(
      { _id: id },
      {
        ...("text" in what ? { text: what.text } : {}),
        state: "text" in what ? "answered" : "closed",
        side: "operator",
        by: operatorUserId,
      }
    );
    if (!saved) return null;
    if ("text" in what) await tellPerson(saved, what.text, requestOrigin);
    return { companyId };
  });
}

/** In the company that asked. Never fails the answer: it stands on the page. */
async function tellPerson(
  request: HelpRequestInterface,
  text: string,
  requestOrigin: string
): Promise<void> {
  try {
    const [person, origin] = await Promise.all([
      User.findById(request.askedBy, "emailAddress").lean<Person>(),
      linkOrigin(requestOrigin),
    ]);
    if (!person?.emailAddress) return;
    await mailFromOperator(
      [person.emailAddress],
      buildDashboardMail({
        subject: "Antwort auf Ihre Frage",
        paragraphs: ["Wir haben Ihre Frage beantwortet:", typed(text)],
        button: {
          label: "Ansehen und antworten",
          url: `${origin}/at-AT/dashboard/hilfe/frage`,
        },
      })
    );
  } catch (error) {
    console.error("HELP_ANSWER_NOT_MAILED", error);
  }
}

/** To the office of the operator. Never fails the question. */
export async function tellOperatorOffice(
  { company, text }: { company: string; text: string },
  requestOrigin: string
): Promise<void> {
  try {
    await runAsCompany(OPERATOR_ID, async () => {
      const { office } = await companyIdentity();
      if (!office) return;
      await sendDashboardMail(
        office,
        buildDashboardMail({
          subject: `Frage von „${company}“`,
          paragraphs: [`Jemand von „${company}“ schreibt:`, typed(text)],
          button: {
            label: "Antworten",
            url: `${await linkOrigin(requestOrigin)}/at-AT/dashboard/betreiber/hilfe`,
          },
        })
      );
    });
  } catch (error) {
    console.error("HELP_QUESTION_NOT_MAILED", error);
  }
}

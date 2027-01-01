/**
 * What the company and single Anfragen have chosen for the conversations
 * with the assistant (keeping.ts), and how it gets to the conversations.
 * Server only.
 *
 * Mongo deletes a conversation at its `expiresAt`. `keep` beside it says by
 * which rule that was worked out, so whoever still follows another one is
 * found and comes along, a few at a time (`applyKeeping`).
 */
import type { Model } from "mongoose";
import AssistantChat from "../db/models/assistantChat";
import AssistantPastChat from "../db/models/assistantPastChat";
import CompanySetup from "../db/models/companySetup";
import Submit from "../db/models/submit";
import { ownDocumentId } from "../platform/perCompany";
import type { HistoryMessage } from "./history";
import {
  type AssistantKeeping,
  expiresAtOf,
  goesBefore,
  isShorter,
  type KeepRule,
  readKeepingValue,
  type SubmitKeeping,
} from "./keeping";
import { titleOf, wordsIn } from "./talkText";

const documentId = () => ownDocumentId("assistant-keeping");

async function connect(): Promise<void> {
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
}

/** What counts in the company of the frame, also if nobody has chosen. */
export async function readKeeping(): Promise<AssistantKeeping> {
  await connect();
  const stored = await CompanySetup.findById(documentId(), "value").lean<{
    value: unknown;
  }>();
  return readKeepingValue(stored?.value);
}

/** The Anfrage and the company, for the menu of the Anfrage. */
export async function readSubmitKeeping(
  submitId: string
): Promise<SubmitKeeping> {
  const [{ projects }, submit] = await Promise.all([
    readKeeping(),
    Submit.findById(submitId, "assistantKeep").lean<{
      assistantKeep?: KeepRule | null;
    }>(),
  ]);
  return { own: submit?.assistantKeep ?? null, company: projects };
}

/** The rule for a conversation, by where it is. */
export async function ruleFor(submitId: string | null): Promise<KeepRule> {
  if (!submitId) return (await readKeeping()).others;
  const { own, company } = await readSubmitKeeping(submitId);
  return own ?? company;
}

const MODELS: readonly Model<any>[] = [AssistantChat, AssistantPastChat];

/** Conversations one rule counts for. */
interface Scope {
  rule: KeepRule;
  where: Record<string, unknown>;
}

async function scopesOf({
  projects,
  others,
}: AssistantKeeping): Promise<Scope[]> {
  const special = await Submit.find(
    { assistantKeep: { $ne: null } },
    "assistantKeep"
  ).lean<{ _id: unknown; assistantKeep: KeepRule }[]>();
  return [
    { rule: others, where: { submitId: null } },
    {
      rule: projects,
      where: { submitId: { $nin: [null, ...special.map(({ _id }) => _id)] } },
    },
    ...special.map(({ _id, assistantKeep }) => ({
      rule: assistantKeep,
      where: { submitId: _id },
    })),
  ];
}

/** How many of these would go at once with a new rule. */
async function countGoing(
  where: Record<string, unknown>,
  rule: KeepRule,
  now: number
): Promise<number> {
  const before = goesBefore(rule, now);
  if (!before) return 0;
  const counts = await Promise.all(
    MODELS.map((model) =>
      model.countDocuments({
        ...where,
        title: { $ne: null },
        lastAt: { $lte: before },
        // The others are going anyway, within a minute.
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date(now) } }],
      })
    )
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

/**
 * How many conversations go at once if the company changes its rules like
 * this. Null: nothing is kept shorter than before, no need to ask.
 */
export async function countWithKeeping(
  next: AssistantKeeping,
  now: number = Date.now()
): Promise<number | null> {
  const before = await readKeeping();
  const shorter = {
    projects: isShorter(next.projects, before.projects),
    others: isShorter(next.others, before.others),
  };
  if (!shorter.projects && !shorter.others) return null;
  await applyKeeping();
  const [others, projects] = await scopesOf(next);
  const counts = await Promise.all([
    shorter.others ? countGoing(others.where, others.rule, now) : 0,
    shorter.projects ? countGoing(projects.where, projects.rule, now) : 0,
  ]);
  return counts[0] + counts[1];
}

/** The same for one Anfrage; null as the new rule: as in the company. */
export async function countWithSubmitKeeping(
  submitId: string,
  next: KeepRule | null,
  now: number = Date.now()
): Promise<number | null> {
  const { own, company } = await readSubmitKeeping(submitId);
  const rule = next ?? company;
  if (!isShorter(rule, own ?? company)) return null;
  await applyKeeping();
  return countGoing({ submitId }, rule, now);
}

/** Saves it; the conversations follow with `applyKeeping`. */
export async function saveKeeping(value: AssistantKeeping): Promise<void> {
  await connect();
  const _id = documentId();
  await CompanySetup.updateOne(
    { _id },
    { $set: { value, updatedAt: new Date() }, $setOnInsert: { version: 1 } },
    { upsert: true }
  );
}

export async function saveSubmitKeeping(
  submitId: string,
  own: KeepRule | null
): Promise<void> {
  await Submit.updateOne({ _id: submitId }, { $set: { assistantKeep: own } });
}

const AT_ONCE = 200;

interface Waiting {
  _id: unknown;
  lastAt?: Date | null;
  updatedAt?: Date;
}

/**
 * Conversations from before they were kept longer have no `lastAt`, and can
 * be found neither by their name nor by their words.
 */
async function missingIn(model: Model<any>, { _id, updatedAt }: Waiting) {
  const stored = await model
    .findById(_id, "messages")
    .lean<{ messages: string[] }>();
  const history = (stored?.messages ?? []).map(
    (message): HistoryMessage => JSON.parse(message)
  );
  return {
    lastAt: updatedAt ?? new Date(),
    title: titleOf(history),
    words: wordsIn(history),
  };
}

async function applyTo(
  model: Model<any>,
  { rule, where }: Scope,
  until: number
): Promise<boolean> {
  for (;;) {
    if (Date.now() > until) return false;
    const waiting = await model
      .find({ ...where, keep: { $ne: rule } }, "lastAt updatedAt")
      .limit(AT_ONCE)
      .lean<Waiting[]>();
    if (!waiting.length) return true;
    const changes = [];
    for (const chat of waiting) {
      const more = chat.lastAt ? null : await missingIn(model, chat);
      changes.push({
        updateOne: {
          // A new message meanwhile has brought its own date; the next round
          // looks at it again.
          filter: { _id: chat._id, lastAt: chat.lastAt ?? null },
          update: {
            $set: {
              ...more,
              keep: rule,
              expiresAt: expiresAtOf(rule, chat.lastAt ?? more!.lastAt),
            },
          },
          timestamps: false,
        },
      });
    }
    await model.bulkWrite(changes as never[], { ordered: false });
  }
}

/**
 * Brings every conversation of the company of the frame to the rule that
 * counts for it now. False if there was no time for all of them; the rest
 * follows with the next run of the hourly task, or of this.
 */
export async function applyKeeping(maxMs = 20_000): Promise<boolean> {
  const until = Date.now() + maxMs;
  for (const scope of await scopesOf(await readKeeping())) {
    for (const model of MODELS) {
      if (!(await applyTo(model, scope, until))) return false;
    }
  }
  return true;
}

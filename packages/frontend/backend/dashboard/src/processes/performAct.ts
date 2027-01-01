/**
 * Does one thing the assistant wanted (acts.ts), at once or after somebody
 * of the office has clicked. Server only. Whether it may is decided before:
 * by `judge` for the assistant, by the rights of the person for the card.
 */
import {
  type ActionContext,
  type ActionResult,
  done,
  failed,
  linkOf,
  NO_PROJECT,
  runAction,
  valuesOf,
  writeProjectField,
} from "../builder/ruleActions";
import { companyValues } from "../builder/ownText";
import User from "../db/models/user";
import { buildOwnMail } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { askedPeople, loadProject } from "../requests/requestPeople";
import type { Act } from "./acts";
import { foldersOf, moveFile } from "./folders";
import {
  makeOfferDraft,
  makeTask,
  requestMissing,
  requestThis,
} from "./officeTasks";

/** Only people of this project: no address ever comes from outside. */
async function addressesOf(
  submitId: string,
  to: "customer" | "crew"
): Promise<string[]> {
  const project = await loadProject(submitId);
  if (!project) return [];
  if (to === "customer") {
    const own = project.emailAddress?.trim();
    return own ? [own] : [];
  }
  const { userIds } = await askedPeople(
    { submitId, to: "crew", toUserId: null },
    project
  );
  const users = await User.find({ _id: { $in: userIds } }, "emailAddress").lean<
    { emailAddress?: string }[]
  >();
  return Array.from(
    new Set(
      users.flatMap(({ emailAddress }) => {
        const address = emailAddress?.trim();
        return address ? [address] : [];
      })
    )
  );
}

async function send(
  to: "customer" | "crew",
  text: { subject: string; body: string },
  { project }: ActionContext
): Promise<ActionResult> {
  if (!project) return NO_PROJECT;
  const addresses = await addressesOf(project.submitId, to);
  if (!addresses.length) {
    return failed(
      to === "customer"
        ? "Vom Kunden gibt es keine E-Mail-Adresse."
        : "Im Montageteam ist noch niemand, der sie bekommen kann."
    );
  }
  const mail = buildOwnMail(
    { ...text, common: await companyValues() },
    valuesOf(project),
    {
      button: { label: "Zum Projekt", url: await linkOf(project) },
      footer:
        "Melden Sie sich mit dieser E-Mail-Adresse an, dann sehen Sie Ihr Projekt. Fragen? Antworten Sie einfach auf diese E-Mail.",
    }
  );
  for (const address of addresses) await sendDashboardMail(address, mail);
  return done(
    to === "customer"
      ? "Nachricht an den Kunden gesendet."
      : "Nachricht an das Montageteam gesendet."
  );
}

async function sortFiles(
  moves: Extract<Act, { kind: "files" }>["moves"],
  { project }: ActionContext
): Promise<ActionResult> {
  if (!project) return NO_PROJECT;
  const { submitId } = project;
  const { files } = await foldersOf(submitId);
  const moved: { assetId: string; from: string; to: string }[] = [];
  for (const { assetId, vaultId } of moves) {
    const file = files.find((entry) => entry.assetId === assetId);
    if (!file || file.isFixed || file.vaultId === vaultId) continue;
    if (await moveFile(submitId, assetId, file.vaultId, vaultId)) {
      moved.push({ assetId, from: file.vaultId, to: vaultId });
    }
  }
  if (!moved.length) return failed("Die Dateien liegen nicht mehr dort.");
  return done(
    moved.length === 1
      ? "1 Datei einsortiert."
      : `${moved.length} Dateien einsortiert.`,
    { kind: "files", moves: moved }
  );
}

export interface ActContext extends ActionContext {
  /** Stays the same if it is tried again. */
  id: string;
  /** By the assistant alone: what somebody has written stays. */
  isAlone: boolean;
}

async function perform(act: Act, context: ActContext): Promise<ActionResult> {
  const { project, origin, isAlone } = context;
  if (!project) return NO_PROJECT;
  const byUserId = isAlone ? null : origin.actor.dbUserId;
  switch (act.kind) {
    case "task":
      return makeTask(act, context, context.id);
    case "missing":
      return requestMissing(
        { keys: act.keys, days: act.days },
        context,
        byUserId
      );
    case "field":
      return writeProjectField(
        project.submitId,
        act.fieldId,
        act.value,
        origin.actor,
        isAlone
      );
    case "files":
      return sortFiles(act.moves, context);
    case "message":
      return send(act.to, act, context);
    case "write":
      return send("customer", act, context);
    case "summary":
      return done(act.text);
    case "ask":
      return requestThis(
        { kind: act.what, to: act.to, title: act.title, hint: act.hint },
        act.days,
        context,
        byUserId
      );
    case "nextStep":
      return runAction({ kind: "nextStep" }, context);
    case "offerDraft":
      return makeOfferDraft(context, context.id);
  }
}

/** Never throws: what went wrong is part of the answer. */
export async function performAct(
  act: Act,
  context: ActContext
): Promise<ActionResult> {
  try {
    return await perform(act, context);
  } catch (error) {
    console.error("PROCESS_ACT_FAILED", act.kind, context.id, error);
    return { ok: false, text: "Das hat nicht geklappt." };
  }
}

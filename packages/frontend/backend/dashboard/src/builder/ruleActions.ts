/**
 * What a rule can do. Server only. This is the whole list: nothing here
 * releases, deletes or changes the rights of a login, and nothing may be
 * added that does.
 *
 * Everything goes the same way as when a person does it: checked, in the
 * Änderungsprotokoll (as „Automatische Regel“) and with its events.
 */
import { randomUUID } from "node:crypto";
import {
  addMemberRights,
  DEFAULT_MEMBER_RIGHTS,
  hasAllRights,
} from "../auth/invitations";
import { RULE_ACTOR_ID } from "../auth/audit";
import { COMPANY_CONTENT_RIGHTS } from "../submits/defaultMembers";
import { officeAddress } from "../closing/officeAddress";
import { dashboardLinks } from "../auth/participants";
import type { StoredMember } from "../auth/submitInput";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { buildOwnMail } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { newTask, sortTasks, TASK_LIMITS } from "../orders/stepTasks";
import {
  type AuditActor,
  recordChanges,
  setWithAudit,
} from "../platform/auditStore";
import { backgroundOrigin } from "../platform/companyIdentity";
import { membersById } from "../platform/companyMembers";
import { emitEvent } from "../platform/events";
import { isFeatureOn } from "../platform/featureStore";
import { invitedByName } from "../portal/assignmentStore";
import { createTemplateSteps } from "../templates/createSteps";
import { buildStepTemplate } from "../templates/stepTemplates";
import { submitScopeOf } from "../templates/templateMatching";
import { loadTemplates } from "../templates/templateStore";
import { parseValues, readValue, valueText } from "./customFields";
import { loadValues, saveValues } from "./customValueStore";
import { valuesForTemplate } from "./templateValues";
import { notifyPeople } from "./notifyPeople";
import { companyValues } from "./ownText";
import type { RuleProject } from "./ruleFacts";
import type { Undo } from "../processes/run";
import type { Rule, RuleAction } from "./rules";
import { loadSetup } from "./setupStore";
import { officeOf } from "../daily/noticeReceiver";
import { todayInVienna } from "../platform/inputs";
import {
  proposedDeadline,
  readRequest,
  type RequestOrigin,
} from "../requests/request";
import { tellAsked } from "../requests/requestNotices";
import { createRequests } from "../requests/requestStore";
import { tell } from "../daily/notify";
import { fillLine, type TextValues } from "./textFormat";

export interface ActionResult {
  ok: boolean;
  /** For the list of the runs: no names, no addresses. */
  text: string;
  /** It may work in a while: the mail server did not answer. */
  mayRetry?: true;
  /** How to take it back; for „Abläufe“ (processes/undo.ts). */
  undo?: Undo;
}

export const done = (text: string, undo?: Undo): ActionResult => ({
  ok: true,
  text,
  ...(undo ? { undo } : {}),
});
export const failed = (text: string): ActionResult => ({ ok: false, text });
const failedForNow = (text: string): ActionResult => ({
  ok: false,
  text,
  mayRetry: true,
});

export const NO_PROJECT = failed("Dafür braucht es ein Projekt.");
export const NOT_A_MEMBER = failed("Die Person gehört nicht mehr zur Firma.");

/** What does it: a rule, or an „Ablauf“ (processes/processActions.ts). */
export interface ActionOrigin {
  /** Never twice for the same thing: „rule:<id>“. */
  key: string;
  /** „Regel „Neue Anfrage durchsehen““, for people of the company. */
  words: string;
  actor: AuditActor;
  /** How it is noted at what was asked for; „rule“ if missing. */
  asks?: RequestOrigin;
  /** Ids that stay the same when it is tried again; else a new one. */
  newId?: () => string;
}

export const ruleOrigin = ({
  id,
  name,
}: Pick<Rule, "id" | "name">): ActionOrigin => ({
  key: `rule:${id}`,
  words: `Regel „${name}“`,
  actor: { userId: `rule:${id}`, dbUserId: RULE_ACTOR_ID },
});

export interface ActionContext {
  origin: ActionOrigin;
  /** As it is now: an action before this one may have changed it. */
  project: RuleProject | null;
  /** More placeholders, for what stays in the company. */
  values?: TextValues;
}
type Context = ActionContext;

const actorOf = ({ origin }: Context): AuditActor => origin.actor;

export const valuesOf = (project: RuleProject | null): TextValues => ({
  "kunde.name": project?.customerName,
  "projekt.name": project?.heading,
  "schritt.name": project?.facts.stepTitle,
});

/** Only somebody who belongs to the company right now. */
export async function memberAddress(personId: string): Promise<string | null> {
  if (!(await membersById([personId])).has(personId)) return null;
  const user = await User.findById(personId, "emailAddress").lean<{
    emailAddress?: string;
  }>();
  return user?.emailAddress?.trim() || null;
}

export async function linkOf(project: RuleProject | null): Promise<string> {
  const origin = await backgroundOrigin();
  return project
    ? dashboardLinks({ origin, locale: "at-AT", submitId: project.submitId })
        .projectUrl
    : `${origin.replace(/\/+$/, "")}/at-AT/dashboard`;
}

/** An own field of a project, checked like on the page. */
export async function writeProjectField(
  submitId: string,
  fieldId: string,
  value: unknown,
  actor: AuditActor,
  /** Leaves what somebody has written there. */
  onlyIfEmpty = false
): Promise<ActionResult> {
  if (!(await isFeatureOn("ownFields"))) {
    return failed("Eigene Felder sind ausgeschaltet.");
  }
  const { fields } = await loadSetup("customFields");
  const field = fields.find(
    ({ id, target, isRetired }) =>
      id === fieldId && target === "project" && !isRetired
  );
  if (!field || field.type === "file") {
    return failed("Das Feld gibt es nicht mehr.");
  }
  const parsed = parseValues([field], "admin", {
    [field.id]:
      field.type === "choices" && value !== null && !Array.isArray(value)
        ? [value]
        : value,
  });
  if ("errors" in parsed) {
    return failed("Der Wert passt nicht mehr zum Feld.");
  }
  const stored = await loadValues("project", submitId);
  const before = stored[field.id] ?? null;
  const after = parsed.values[field.id] ?? null;
  if (onlyIfEmpty && valueText(field, before)) {
    return failed("Das Feld ist schon ausgefüllt.");
  }
  await saveValues(
    { target: "project", targetId: submitId, submitId },
    parsed.values
  );
  await recordChanges(
    actor,
    { entityType: "submit", entityId: submitId, submitId },
    "update",
    "value",
    [
      {
        key: field.label,
        before: valueText(field, readValue(field, before)) || null,
        after: valueText(field, after) || null,
      },
    ]
  );
  return done("Eigenes Feld gesetzt.", {
    kind: "field",
    fieldId: field.id,
    before,
    after,
  });
}

type Runner<K extends RuleAction["kind"]> = (
  action: Extract<RuleAction, { kind: K }>,
  context: Context
) => Promise<ActionResult>;

const RUNNERS: { [K in RuleAction["kind"]]: Runner<K> } = {
  mail: async (action, { project, origin, values }) => {
    const toCustomer = action.to === "customer";
    if (toCustomer && !project) return NO_PROJECT;
    if (toCustomer && !action.confirmed) return failed("Nicht bestätigt.");
    const to = toCustomer
      ? project?.customerAddress
      : action.to === "office"
        ? await officeAddress()
        : await memberAddress(action.personId);
    if (!to) {
      return toCustomer
        ? failed("Vom Kunden gibt es keine E-Mail-Adresse.")
        : NOT_A_MEMBER;
    }
    await sendDashboardMail(
      to,
      buildOwnMail(
        {
          subject: action.subject,
          body: action.body,
          common: await companyValues(),
        },
        { ...(toCustomer ? {} : values), ...valuesOf(project) },
        {
          button: {
            label: project ? "Zum Projekt" : "Zum Dashboard",
            url: await linkOf(project),
          },
          footer: toCustomer
            ? "Melden Sie sich mit dieser E-Mail-Adresse an, dann sehen Sie Ihr Projekt. Fragen? Antworten Sie einfach auf diese E-Mail."
            : `Diese E-Mail kommt von selbst: ${origin.words}.`,
        }
      )
    );
    return done(
      toCustomer
        ? "E-Mail an den Kunden gesendet."
        : action.to === "office"
          ? "E-Mail ans Büro gesendet."
          : "E-Mail gesendet."
    );
  },

  notify: async (action, { project, origin, values }) => {
    const address =
      action.to === "office"
        ? await officeAddress()
        : await memberAddress(action.personId);
    if (!address) return NOT_A_MEMBER;
    const text = fillLine(action.text, {
      ...values,
      ...(await companyValues()),
      ...valuesOf(project),
    });
    const submitId = project?.submitId ?? null;
    const isToOffice = action.to === "office";
    const people = isToOffice ? await officeOf(submitId) : [action.personId];
    const mailNow = await tell({
      to: people,
      notices: [
        {
          occasion: "rule",
          text,
          path: submitId ? `/dashboard/submits/${submitId}` : "/dashboard",
          submitId,
          key: `${origin.key}:${submitId ?? ""}`,
        },
      ],
    });
    // The mailbox of the office always gets it.
    if (!isToOffice && !mailNow.has(action.personId)) {
      return done("Mitteilung gesendet.");
    }
    const sent = await notifyPeople({
      addresses: [address],
      text,
      url: await linkOf(project),
      from: origin.words,
    });
    return sent
      ? done("Mitteilung gesendet.")
      : failedForNow("Die Mitteilung ließ sich nicht senden.");
  },

  task: async (action, { project, origin, values }) => {
    if (!project) return NO_PROJECT;
    if (!(await isFeatureOn("stepTasks"))) {
      return failed("Aufgaben sind ausgeschaltet.");
    }
    if (!project.currentStepId) {
      return failed("Das Projekt hat noch keinen Schritt.");
    }
    const filter = { _id: project.currentStepId, submitId: project.submitId };
    const step = await Step.findOne(filter, "tasks").lean<{
      tasks?: { order: number }[];
    }>();
    const tasks = sortTasks(step?.tasks);
    const title = fillLine(action.title, {
      ...values,
      ...(await companyValues()),
      ...valuesOf(project),
    });
    const taskId = origin.newId?.() ?? randomUUID();
    const isThere = (step?.tasks as { id?: string }[] | undefined)?.some(
      ({ id }) => id === taskId
    );
    if (isThere) return done("Aufgabe angelegt.");
    const { matchedCount } = await Step.updateOne(
      {
        ...filter,
        [`tasks.${TASK_LIMITS.tasks - 1}`]: { $exists: false },
      },
      {
        $push: {
          tasks: newTask(
            { title, needsPhoto: action.needsPhoto },
            (tasks[tasks.length - 1]?.order ?? 0) + 1,
            taskId
          ),
        },
      }
    );
    return matchedCount
      ? done("Aufgabe angelegt.", {
          kind: "stepTask",
          stepId: project.currentStepId,
          taskId,
        })
      : failed("Der Schritt hat schon zu viele Aufgaben.");
  },

  addPerson: async ({ personId }, context) => {
    const { project } = context;
    if (!project) return NO_PROJECT;
    if (!(await membersById([personId])).has(personId)) return NOT_A_MEMBER;
    const { submitId, members } = project;
    if (hasAllRights(members, personId, [...DEFAULT_MEMBER_RIGHTS])) {
      return done("Die Person war schon dabei.");
    }
    const user = await User.findById(personId, "createdUserAuthId").lean<{
      createdUserAuthId?: string | null;
    }>();
    await invitedByName(submitId, personId);
    // Read and write in this one project, like somebody invited by hand.
    const isSaved = await setWithAudit(
      Submit,
      // Only if nobody changed the members meanwhile.
      { _id: submitId, "members.userUid": { $ne: personId } },
      {
        members: addMemberRights(
          members,
          {
            userUid: personId,
            userAuthId: user?.createdUserAuthId ?? null,
            rights: [...DEFAULT_MEMBER_RIGHTS],
          },
          new Date()
        ),
      },
      actorOf(context),
      { entityType: "submit", entityId: submitId, submitId }
    );
    return isSaved
      ? done("Person hinzugefügt.")
      : done("Die Person war schon dabei.");
  },

  nextStep: async (_action, context) => {
    const { project } = context;
    if (!project) return NO_PROJECT;
    const { submitId, currentStepId } = project;
    const steps = await Step.find({ submitId }, "order")
      .sort({ order: 1, _id: 1 })
      .lean<{ _id: unknown }[]>();
    const ids = steps.map(({ _id }) => String(_id));
    const next = ids[currentStepId ? ids.indexOf(currentStepId) + 1 : 0];
    if (!next || (currentStepId && !ids.includes(currentStepId))) {
      return failed("Es gibt keinen weiteren Schritt.");
    }
    const before = await setWithAudit(
      Submit,
      { _id: submitId, currentStepId },
      { currentStepId: next },
      actorOf(context),
      { entityType: "submit", entityId: submitId, submitId }
    );
    if (!before) return failed("Der Schritt wurde gerade geändert.");
    await emitEvent("stepChanged", {
      submitId,
      byUserId: null,
      stepId: next,
      previousStepId: currentStepId,
    });
    return done("Einen Schritt weiter gesetzt.", {
      kind: "step",
      from: currentStepId,
      to: next,
    });
  },

  setField: (action, { project, origin }) =>
    project
      ? writeProjectField(
          project.submitId,
          action.fieldId,
          action.value,
          origin.actor
        )
      : Promise.resolve(NO_PROJECT),

  template: async ({ templateKey }, context) => {
    const { project } = context;
    if (!project) return NO_PROJECT;
    const template = (await loadTemplates()).find(
      ({ key }) => key === templateKey
    );
    if (!template) return failed("Die Vorlage gibt es nicht mehr.");
    const { submitId } = project;
    const submit = await Submit.findById(
      submitId,
      "data manual services"
    ).lean<{
      data?: unknown;
      manual?: unknown;
      services?: unknown;
    }>();
    const values = await valuesForTemplate(
      { ...submit, _id: submitId },
      template
    );
    const steps = buildStepTemplate(
      { ...submitScopeOf(submit ?? {}), values },
      template
    );
    const now = new Date();
    const { created } = await createTemplateSteps({
      submitId,
      template: steps,
      stepKeys: steps.filter(({ proposed }) => proposed).map(({ key }) => key),
      // Whoever runs the project works in its steps, too.
      access: {
        visibility: "private",
        members: project.members
          .filter(
            ({ userUid, rights }) => userUid && rights?.includes("assignRights")
          )
          .map(
            ({ userUid, userAuthId }): StoredMember => ({
              userUid: String(userUid),
              ...(userAuthId ? { userAuthId } : {}),
              rights: [...COMPANY_CONTENT_RIGHTS],
              modifiedAt: now,
            })
          ),
      },
      actor: actorOf(context),
    });
    return done(
      created.length === 1
        ? "1 Schritt angelegt."
        : created.length
          ? `${created.length} Schritte angelegt.`
          : "Alle Schritte gab es schon."
    );
  },

  request: async (action, { project, origin }) => {
    if (!project) return NO_PROJECT;
    if (!(await isFeatureOn("customerRequests"))) {
      return failed("„Fehlendes anfordern“ ist ausgeschaltet.");
    }
    if (action.to === "customer" && !action.confirmed) {
      return failed("Nicht bestätigt.");
    }
    const made = await createRequests(
      project.submitId,
      [
        readRequest({
          ...action,
          kind: action.what,
          dueDate: proposedDeadline(todayInVienna(), action.days),
          origin: origin.asks ?? "rule",
          // The same rule does not ask twice for the same thing.
          originKey: `${origin.key}:${action.title}`.slice(0, 120),
        }),
      ],
      null
    );
    if (!made.length) return done("Das war schon angefordert.");
    const { people } = await tellAsked(made, "asked");
    return done(
      people
        ? "Etwas angefordert."
        : "Angefordert. Es gibt aber niemanden, der es gleich erfährt.",
      { kind: "requests", ids: made.map(({ _id }) => _id) }
    );
  },
};

/** Never throws: what went wrong is part of the answer. */
export async function runAction(
  action: RuleAction,
  context: Context
): Promise<ActionResult> {
  try {
    return await (RUNNERS[action.kind] as Runner<RuleAction["kind"]>)(
      action as never,
      context
    );
  } catch (error) {
    console.error("RULE_ACTION_FAILED", context.origin.key, action.kind, error);
    return failedForNow(
      action.kind === "mail" || action.kind === "notify"
        ? "Die E-Mail ließ sich nicht senden."
        : "Das hat nicht geklappt."
    );
  }
}

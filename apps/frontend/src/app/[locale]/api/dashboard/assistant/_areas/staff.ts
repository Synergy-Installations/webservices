import { z } from "zod";
import {
  ACCESS_RIGHT_LABELS,
  KNOWN_ACCESS_RIGHTS,
  type KnownAccessRight,
} from "@com.synergy/frontend-backend-dashboard/access";
import { canInviteToSubmit } from "@com.synergy/frontend-backend-dashboard/invitations";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { contactDataOf } from "@com.synergy/frontend-backend-dashboard/assistant/redact";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type { AccessRequestListItem } from "@com.synergy/frontend-backend-dashboard/accessRequests";
import { RIGHTS_TEMPLATES } from "@com.synergy/frontend-backend-dashboard/rightsTemplates";
import type {
  OwnRole,
  RoleSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/roles";
import { parsePersonInvitation } from "@com.synergy/frontend-backend-dashboard/companies/people";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as requestsRoute } from "../../access-requests/route";
import { GET as usersRoute } from "../../admin/users/route";
import { GET as teamsRoute } from "../../montage/teams/route";
import { GET as peopleRoute } from "../../settings/people/route";
import { GET as setupRoute } from "../../settings/setup/[part]/route";
import { GET as submitRoute } from "../../submits/[id]/route";
import { readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, id } from "../_tools/_inputs";
import { type Member, nameOf, readMembers } from "../_tools/people";
import { needed, readingTool, valid, weighty } from "./_area";

interface Person {
  _id: string;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
  createdUserAuthId?: string | null;
  accessRights: string[];
  montageTeamId: string | null;
  roleId?: string | null;
}
interface Team {
  _id: string;
  name: string;
  active: boolean;
}
interface ProjectMember {
  userUid: string;
  rights: string[];
}

const MEMBER_RIGHTS = {
  read: "Lesen",
  write: "Schreiben",
  assignRights: "Rechte zuteilen",
} as const;

const rightNames = (rights: readonly string[]): string =>
  rights
    .map((right) =>
      say(ACCESS_RIGHT_LABELS[right as KnownAccessRight] ?? right)
    )
    .join("\n") || say("Keine besonderen Rechte");
const memberRightNames = (rights: readonly string[]): string =>
  rights
    .map((right) =>
      say(MEMBER_RIGHTS[right as keyof typeof MEMBER_RIGHTS] ?? right)
    )
    .join(", ") || say("Nur einzelne Teile");

const usersAt = (suche?: string) => ({
  path: "admin/users",
  query: suche ? { search: suche } : { limit: "200" },
});

export const readStaff = readingTool({
  name: "mitarbeiter_lesen",
  text: "Wer in der Firma arbeitet und was jeder darf.",
  status: "Liest die Personen der Firma …",
  uses: ["suche", "anfrage"],
  readings: {
    personen: {
      text: "Personen der Firma mit Rechten, Rolle und Team, mit `suche` nach dem Namen",
      route: usersRoute,
      at: ({ suche }) => usersAt(suche),
      pick: (people: Person[]) =>
        people.map((person) => ({
          kennung: person._id,
          name: nameOf(person as Member),
          rechte: person.accessRights.map(
            (right) => ACCESS_RIGHT_LABELS[right as KnownAccessRight] ?? right
          ),
          rolle: person.roleId,
          team: person.montageTeamId,
          angemeldet: !!person.createdUserAuthId,
        })),
    },
    teams: {
      text: "Montageteams mit Kennung",
      route: teamsRoute,
      at: () => ({ path: "montage/teams" }),
    },
    zugriffsanfragen: {
      text: "wer um Zugriff auf ein Projekt gebeten hat",
      route: requestsRoute,
      at: () => ({ path: "access-requests" }),
      pick: (list: AccessRequestListItem[]) =>
        list.map(({ requester, _id, ...rest }) => ({
          kennung: _id,
          wer: requester.name || "Ohne Namen",
          ...rest,
        })),
    },
    rechte_im_projekt: {
      text: "wer in einer Anfrage was darf (Lesen, Schreiben, Rechte zuteilen)",
      route: submitRoute,
      at: ({ anfrage: named }, context) => {
        const submitId = submitOf(context, named);
        return { path: `submits/${submitId}`, params: { id: submitId } };
      },
      pick: ({ members }: { members?: ProjectMember[] }) =>
        (members ?? []).map(({ userUid, rights }) => ({
          person: String(userUid),
          darf: memberRightNames(rights),
        })),
    },
  },
});

const findPerson = async (context: ToolContext, personId: string) => {
  const people = await readRoute<Person[]>(context, usersRoute, usersAt());
  return needed(
    people.find(({ _id }) => _id === personId),
    "Diese Person gehört nicht zur Firma."
  );
};
const findTeam = async (context: ToolContext, teamId: string) =>
  needed(
    (
      await readRoute<Team[]>(context, teamsRoute, { path: "montage/teams" })
    ).find(({ _id }) => _id === teamId),
    "Dieses Team gibt es nicht."
  );
const ONLY_ADMINS = "Rechte vergeben nur Administratoren.";

type TemplateKey = keyof typeof RIGHTS_TEMPLATES;
const TEMPLATES = Object.keys(RIGHTS_TEMPLATES) as [TemplateKey];

export const invitePerson = proposeTool({
  name: "mitarbeiter_einladen",
  description:
    "Karte: jemanden in die Firma einladen oder die Einladung noch einmal schicken. Die E-Mail-Adresse nimmt das Programm aus der Frage. Subfirmen und Kunden lädt man in ein Projekt ein.",
  input: z.object({
    vorname: z.string().max(60).optional(),
    nachname: z.string().max(60).optional(),
    als: z
      .enum(TEMPLATES)
      .describe(
        TEMPLATES.map((key) => `${key}: ${RIGHTS_TEMPLATES[key].name}`).join(
          ", "
        )
      )
      .optional(),
    team: id("Kennung des Montageteams").optional(),
    nochmal_an: id("Kennung einer Person, die schon eingeladen ist").optional(),
  }),
  status: "Bereitet die Einladung vor …",
  async run(input, context: ToolContext) {
    // Refuses whoever is no administrator.
    const people = await readRoute<Person[]>(context, peopleRoute, {
      path: "settings/people",
    });
    if (input.nochmal_an) {
      const person = needed(
        people.find(({ _id }) => _id === input.nochmal_an),
        "Diese Person gehört nicht zur Firma."
      );
      return weighty({
        title: say("Einladung noch einmal schicken"),
        verb: say("Schicken"),
        lines: [{ label: say("Person"), value: nameOf(person as Member) }],
        meaning: {
          what: say("Die Einladung geht noch einmal per E-Mail hinaus."),
          who: say(`Sie geht an ${person.emailAddress}.`),
          undo: say("Eine E-Mail lässt sich nicht zurückholen."),
        },
        action: proposalAction(
          "personInviteAgain",
          { personId: person._id },
          {}
        ),
      });
    }
    const invited = valid(
      parsePersonInvitation(
        {
          emailAddress: needed(
            contactDataOf(context.question).emails[0],
            "Frag nach der E-Mail-Adresse der Person."
          ),
          firstName: input.vorname,
          lastName: input.nachname,
          template: input.als,
          montageTeamId: input.team,
        },
        context.ctx.isOperator
      )
    );
    const team = input.team ? await findTeam(context, input.team) : null;
    const name = [invited.firstName, invited.lastName]
      .filter(Boolean)
      .join(" ");
    return weighty({
      title: say("In die Firma einladen"),
      verb: say("Einladen"),
      lines: cardLines(
        !!name && { label: say("Person"), value: name },
        { label: say("E-Mail"), value: invited.emailAddress },
        {
          label: say("Als"),
          value: say(RIGHTS_TEMPLATES[invited.template].name),
        },
        { label: say("Darf"), value: rightNames(invited.accessRights) },
        !!team && { label: say("Team"), value: team.name }
      ),
      meaning: {
        what: say("Die Person gehört danach zur Firma und hat diese Rechte."),
        who: say("Sie bekommt eine E-Mail mit der Einladung."),
        undo: say(
          "Sie können die Person wieder entfernen, die E-Mail nicht zurückholen."
        ),
      },
      action: proposalAction(
        "personInvite",
        {},
        {
          emailAddress: invited.emailAddress,
          firstName: invited.firstName,
          lastName: invited.lastName,
          template: invited.template,
          montageTeamId: invited.montageTeamId,
        }
      ),
    });
  },
});

export const changeRights = proposeTool({
  name: "mitarbeiter_rechte",
  description: `Karte: Rechte, Rolle oder Montageteam einer Person der Firma ändern. \`rechte\` ist immer die ganze Liste: ${KNOWN_ACCESS_RIGHTS.map(
    (right) => `${right} (${ACCESS_RIGHT_LABELS[right]})`
  ).join(", ")}. Eigene Rollen stehen in einrichtung_lesen (rollen).`,
  input: z.object({
    person: id("Kennung aus mitarbeiter_lesen"),
    rechte: z.array(z.enum(KNOWN_ACCESS_RIGHTS)).max(10).optional(),
    rolle: z
      .string()
      .max(40)
      .describe("Kennung einer eigenen Rolle")
      .optional(),
    team: z
      .union([id("Kennung"), z.literal("keines")])
      .describe("Montageteam")
      .optional(),
  }),
  status: "Bereitet die Rechte vor …",
  async run({ person: personId, rechte, rolle, team }, context: ToolContext) {
    const { ctx } = context;
    if ((rechte || rolle) && !ctx.isAdmin) throw new ToolError(ONLY_ADMINS);
    const person = await findPerson(context, personId);
    if (rechte && rolle) {
      throw new ToolError("Entweder Rechte oder eine Rolle, nicht beides.");
    }
    if (!rechte && !rolle && !team) {
      throw new ToolError("Sag, was sich ändern soll.");
    }
    let role: OwnRole | null = null;
    if (rolle) {
      const { value } = await readRoute<{ value: RoleSetup }>(
        context,
        setupRoute,
        { path: "settings/setup/roles", params: { part: "roles" } }
      );
      role = needed(
        value.roles.find((entry) => entry.id === rolle),
        "Diese Rolle gibt es nicht."
      );
    }
    const isLeavingTeam = team === "keines";
    const nextTeam =
      team && !isLeavingTeam ? await findTeam(context, team) : null;
    const rights = role?.rights ?? rechte;
    return weighty({
      title: say("Rechte ändern"),
      verb: say("Ändern"),
      lines: cardLines(
        { label: say("Person"), value: nameOf(person as Member) },
        !!rights && {
          label: say("Bisher"),
          value: rightNames(person.accessRights),
        },
        !!role && { label: say("Rolle"), value: role.name },
        !!rights && { label: say("Danach"), value: rightNames(rights) },
        !!team && { label: say("Team"), value: nextTeam?.name ?? say("Keines") }
      ),
      meaning: {
        what: say("Die Person darf und sieht ab sofort genau das."),
        who: say(
          `Betroffen ist ${nameOf(person as Member)}${
            person._id === ctx.dbUserId ? ", also Sie selbst" : ""
          }.`
        ),
        undo: say("Sie können es wieder ändern."),
      },
      action: proposalAction(
        "personRights",
        { personId: person._id },
        {
          ...(role ? { roleId: role.id } : {}),
          ...(rechte ? { accessRights: rechte } : {}),
          ...(team ? { montageTeamId: nextTeam?._id ?? null } : {}),
        }
      ),
    });
  },
});

export const removePerson = proposeTool({
  name: "mitarbeiter_entfernen",
  description:
    "Karte: jemanden aus der Firma nehmen. Die Person verliert alle Rechte und ist in keinem Projekt mehr dabei.",
  input: z.object({ person: id("Kennung aus mitarbeiter_lesen") }),
  status: "Bereitet das Entfernen vor …",
  async run({ person: personId }, context: ToolContext) {
    if (!context.ctx.isAdmin) throw new ToolError(ONLY_ADMINS);
    const person = await findPerson(context, personId);
    if (person._id === context.ctx.dbUserId) {
      throw new ToolError(
        "Sich selbst nimmt man nicht über den Assistenten aus der Firma."
      );
    }
    return weighty({
      title: say("Aus der Firma entfernen"),
      verb: say("Entfernen"),
      lines: [
        { label: say("Person"), value: nameOf(person as Member) },
        {
          label: say("Darf bisher"),
          value: rightNames(person.accessRights),
        },
      ],
      meaning: {
        what: say(
          "Die Person hat sofort keinen Zugang mehr, auch zu keinem Projekt."
        ),
        who: say(
          `Betroffen ist ${nameOf(person as Member)}. Was die Person geschrieben hat, bleibt.`
        ),
        undo: say(
          "Rückgängig geht das nur, indem Sie neu einladen und wieder zu den Projekten hinzufügen."
        ),
      },
      action: proposalAction("personRemove", { personId: person._id }, {}),
    });
  },
});

export const decideAccess = proposeTool({
  name: "zugriff_entscheiden",
  description:
    "Karte: jemandem, der um Zugriff auf ein Projekt gebeten hat, den Zugriff geben oder ablehnen.",
  input: z.object({
    zugriffsanfrage: id("Kennung aus mitarbeiter_lesen (zugriffsanfragen)"),
    geben: z.boolean(),
  }),
  status: "Sucht die Bitte um Zugriff …",
  async run({ zugriffsanfrage, geben }, context: ToolContext) {
    const list = await readRoute<AccessRequestListItem[]>(
      context,
      requestsRoute,
      { path: "access-requests" }
    );
    const request = needed(
      list.find(({ _id }) => _id === zugriffsanfrage),
      "Diese Bitte um Zugriff gibt es nicht mehr."
    );
    const who = request.requester.name || request.requester.emailAddress;
    const ids = { requestId: request._id };
    const lines = cardLines(
      { label: say("Person"), value: who },
      { label: say("Projekt"), value: request.projectName },
      !!request.message && { label: say("Nachricht"), value: request.message }
    );
    return geben
      ? weighty({
          title: say("Zugriff geben"),
          verb: say("Bestätigen"),
          lines,
          meaning: {
            what: say("Die Person darf im Projekt danach lesen und schreiben."),
            who: say(`${who} bekommt eine E-Mail.`),
            undo: say("Sie können die Person später wieder herausnehmen."),
          },
          action: proposalAction("accessGrant", ids, { decision: "approve" }),
        })
      : weighty({
          title: say("Zugriff ablehnen"),
          verb: say("Ablehnen"),
          lines,
          meaning: {
            what: say("Die Bitte um Zugriff ist damit erledigt."),
            who: say(`${who} bekommt keine Nachricht.`),
            undo: say("Die Person kann noch einmal fragen."),
          },
          action: proposalAction("accessRefuse", ids, { decision: "reject" }),
        });
  },
});

const memberRights = z
  .array(z.enum(["read", "write", "assignRights"]))
  .max(3)
  .describe("read: Lesen, write: Schreiben, assignRights: Rechte zuteilen");

export const changeMember = proposeTool({
  name: "projekt_beteiligte",
  description:
    "Karte: jemanden in ein Projekt einladen, dort die Rechte ändern oder herausnehmen, oder eine Einladung noch einmal schicken. Zum Einladen nimmt das Programm die E-Mail-Adresse aus der Frage.",
  input: z.object({
    anfrage,
    aktion: z.enum(["einladen", "rechte", "herausnehmen", "nochmal_einladen"]),
    person: id("Kennung aus personen_lesen, außer beim Einladen").optional(),
    name: z.string().max(100).optional(),
    rechte: memberRights.optional(),
  }),
  status: "Bereitet die Beteiligten vor …",
  async run(input, context: ToolContext) {
    const submitId = submitOf(context, input.anfrage);
    const submit = await readRoute<{ members?: ProjectMember[] }>(
      context,
      submitRoute,
      { path: `submits/${submitId}`, params: { id: submitId } }
    );
    if (!canInviteToSubmit(context.ctx, submit)) {
      throw new ToolError(
        "Das dürfen nur der Admin des Projekts und wer Rechte zuteilen darf."
      );
    }
    const project = await projectLine(context, submitId);
    if (input.aktion === "einladen") {
      const address = needed(
        contactDataOf(context.question).emails[0],
        "Frag nach der E-Mail-Adresse der Person."
      );
      const rights = input.rechte ?? ["read", "write"];
      return weighty({
        title: say("Ins Projekt einladen"),
        verb: say("Einladen"),
        lines: cardLines(
          project,
          !!input.name && { label: say("Person"), value: input.name },
          { label: say("E-Mail"), value: address },
          { label: say("Darf"), value: memberRightNames(rights) }
        ),
        meaning: {
          what: say("Die Person sieht danach dieses Projekt."),
          who: say(`Eine E-Mail geht an ${address}.`),
          undo: say(
            "Sie können die Person wieder herausnehmen, die E-Mail nicht zurückholen."
          ),
        },
        action: proposalAction(
          "memberInvite",
          { submitId },
          { emailAddress: address, name: input.name ?? "", rights }
        ),
      });
    }

    const personId = needed(input.person, "Sag, um wen es geht.");
    const known = (await readMembers(context, submitId)).find(
      ({ _id }) => _id === personId
    );
    const person = needed(known, "Diese Person ist hier nicht dabei.");
    const who = { label: say("Person"), value: nameOf(person) };
    if (input.aktion === "nochmal_einladen") {
      return weighty({
        title: say("Einladung noch einmal schicken"),
        verb: say("Schicken"),
        lines: cardLines(project, who),
        meaning: {
          what: say("Die Einladung geht noch einmal per E-Mail hinaus."),
          who: say(`Sie geht an ${nameOf(person)}.`),
          undo: say("Eine E-Mail lässt sich nicht zurückholen."),
        },
        action: proposalAction("memberInviteAgain", { submitId, personId }, {}),
      });
    }
    const { members: before = [] } = submit;
    const member = needed(
      before.find(({ userUid }) => String(userUid) === personId),
      "Diese Person ist nur bei einzelnen Teilen dabei. Das ändert man dort."
    );
    const isLeaving = input.aktion === "herausnehmen";
    const rights = isLeaving
      ? []
      : needed(input.rechte, "Sag, was die Person darf.");
    return weighty({
      title: say(
        isLeaving ? "Aus dem Projekt nehmen" : "Rechte im Projekt ändern"
      ),
      verb: say(isLeaving ? "Herausnehmen" : "Ändern"),
      lines: cardLines(
        project,
        who,
        {
          label: say("Darf bisher"),
          value: memberRightNames(member.rights),
        },
        !isLeaving && {
          label: say("Darf danach"),
          value: memberRightNames(rights),
        }
      ),
      meaning: {
        what: say(
          isLeaving
            ? "Die Person sieht dieses Projekt danach nicht mehr."
            : "Es gilt sofort, in diesem Projekt."
        ),
        who: say(`Betroffen ist ${nameOf(person)}.`),
        undo: say("Sie können es wieder ändern."),
      },
      action: proposalAction(
        "members",
        { submitId },
        {
          previousMembers: before,
          members: isLeaving
            ? before.filter((entry) => entry !== member)
            : before.map((entry) =>
                entry === member ? { ...entry, rights } : entry
              ),
        }
      ),
    });
  },
});

export const changeTeam = proposeTool({
  name: "montageteam_aendern",
  description:
    "Karte: ein Montageteam anlegen, umbenennen oder still- und wieder einsetzen. Ein stillgelegtes Team bekommt keine Termine mehr.",
  input: z.object({
    team: id("Kennung; ohne Angabe ein neues").optional(),
    name: z.string().min(1).max(80).optional(),
    aktiv: z.boolean().optional(),
  }),
  status: "Bereitet das Team vor …",
  async run({ team: teamId, name, aktiv }, context: ToolContext) {
    if (!context.ctx.isMontageAdmin) {
      throw new ToolError(
        "Teams ändert nur, wer den Montagekalender verwaltet."
      );
    }
    const team = teamId ? await findTeam(context, teamId) : null;
    if (team && name === undefined && aktiv === undefined) {
      throw new ToolError("Sag, was sich ändern soll.");
    }
    const meaning = {
      what: say("Es gilt sofort im Montagekalender."),
      who: say("Betroffen sind Büro und Kunden, wenn sie Termine suchen."),
      undo: say("Sie können es jederzeit wieder ändern."),
    };
    return team
      ? weighty({
          title: say("Montageteam ändern"),
          verb: say("Speichern"),
          lines: cardLines(
            { label: say("Team"), value: team.name },
            !!name && { label: say("Neuer Name"), value: name },
            aktiv !== undefined && {
              label: say("Bekommt Termine"),
              value: say(aktiv ? "Ja" : "Nein"),
            }
          ),
          meaning,
          action: proposalAction(
            "teamChange",
            { teamId: team._id },
            {
              ...(name ? { name } : {}),
              ...(aktiv === undefined ? {} : { active: aktiv }),
            }
          ),
        })
      : weighty({
          title: say("Montageteam anlegen"),
          verb: say("Anlegen"),
          lines: [
            { label: say("Name"), value: needed(name, "Nenn einen Namen.") },
          ],
          meaning,
          action: proposalAction("teamNew", {}, { name, color: "#0ea5e9" }),
        });
  },
});

import { z } from "zod";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import {
  dayLabel,
  linkTo,
  spanLabel,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  type ProposalAction,
  proposalAction,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type { ProposalLine } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  defaultReservationEnd,
  latestReservationEnd,
} from "@com.synergy/frontend-backend-dashboard/calendar/reservationDays";
import { bookingMailAudience } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import {
  MAX_REASON,
  type SubstituteTeam,
} from "@com.synergy/frontend-backend-dashboard/calendar/teamResponse";
import { extractSubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatDays } from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { requireMontageAdmin, requireMontageViewer } from "../../montage/_auth";
import { mayCancel } from "../../montage/_bookings";
import { GET as substitutesRoute } from "../../montage/bookings/[id]/response/route";
import { GET as equipmentRoute } from "../../montage/equipment/route";
import { GET as bookingRoute } from "../../submits/[id]/booking/route";
import {
  allowed,
  projectOf,
  readAnswer,
  readRoute,
  submitOf,
  type ToolContext,
} from "../_context";
import { cardLines, projectLine } from "./_cards";
import { anfrage, day, id } from "./_inputs";
import { chosenInProject, serviceNames } from "./_services";
import { type FreeSlot, freeDaysOf, teamName } from "./appointments";

const teams = z
  .array(id("Kennung eines Teams aus freie_tage"))
  .min(1)
  .max(2)
  .optional()
  .describe("Nur wenn ein bestimmtes Team kommen soll");
const geraete = z
  .array(id("Kennung eines Geräts aus freie_tage"))
  .max(20)
  .optional();
const kunde_informieren = z
  .boolean()
  .optional()
  .describe("Standard: ja. Auf der Karte lässt es sich noch ändern.");

/** The appointment and what this person may do with it, from its route. */
async function openBooking(context: ToolContext, named: string | undefined) {
  const submitId = submitOf(context, named);
  const { data, canBook, canReserve } = await readAnswer<{
    data: any;
    canBook: boolean;
    canReserve: boolean;
  }>(context, bookingRoute, {
    path: `submits/${submitId}/booking`,
    params: { id: submitId },
  });
  return {
    submitId,
    booking: data,
    canBook,
    canReserve,
    about: await projectLine(context, submitId),
  };
}

const NO_BOOKING = "Diese Anfrage hat noch keinen Termin.";
const HAS_BOOKING =
  "Diese Anfrage hat schon einen Termin. Nimm termin_verschieben.";

const whenOf = (booking: { startDate: string; endDate: string }): string =>
  say(spanLabel(booking.startDate, booking.endDate) ?? "");
const teamIdsOf = (booking: any): string[] =>
  (booking?.teamIds ?? []).map(String);
const teamsOf = (booking: any): string =>
  teamIdsOf(booking)
    .map((teamId) => teamName(booking.teams ?? [], teamId))
    .join(", ");

/** Without an address no appointment can be stored. */
async function checkAddress(submitId: string): Promise<void> {
  const submit = await Submit.findById(submitId).lean<any>();
  if (extractSubmitFields(submit).address) return;
  throw new ToolError(
    `Für einen Termin fehlt die Adresse. Sie wird auf der Seite ${linkTo.submit(submitId, "angaben")} eingetragen.`
  );
}

/** The free slot of this day, else which days are free. */
async function slotOn(
  context: ToolContext,
  submitId: string,
  start: string,
  teamIds?: readonly string[],
  services?: readonly string[]
): Promise<{
  slot: FreeSlot;
  free: Awaited<ReturnType<typeof freeDaysOf>>;
}> {
  const free = await freeDaysOf(context, submitId, teamIds, services);
  const slot = free.slots.find(({ startDate }) => startDate === start);
  if (slot) return { slot, free };
  const later = free.slots.filter(({ startDate }) => startDate > start);
  const near = (later.length ? later : free.slots)
    .slice(0, 3)
    .map(({ startDate }) => dayLabel(startDate));
  throw new ToolError(
    near.length
      ? `Am ${dayLabel(start)} kann diese Arbeit nicht beginnen. Frei ist es zum Beispiel am ${near.join(", ")}.`
      : "Dafür ist in der nächsten Zeit nichts frei."
  );
}

/** Names of the equipment; refused if one is taken on these days. */
async function equipmentFor(
  context: ToolContext,
  submitId: string,
  equipmentIds: readonly string[],
  days: readonly string[]
): Promise<string> {
  if (!equipmentIds.length) return "";
  const all = await readRoute<
    { _id: string; name: string; takenOn: string[] }[]
  >(context, equipmentRoute, {
    path: "montage/equipment",
    query: { days: days.join(","), submitId },
  });
  return equipmentIds
    .map((wanted) => {
      const entry = all.find(({ _id }) => _id === wanted);
      if (!entry) throw new ToolError("Dieses Gerät gibt es nicht.");
      if (entry.takenOn.length) {
        throw new ToolError(
          `${entry.name} ist am ${entry.takenOn.map(dayLabel).join(", ")} schon vergeben.`
        );
      }
      return entry.name;
    })
    .join(", ");
}

/**
 * Who gets an e-mail. Whether the customer does can be chosen on the card;
 * each choice is a call of its own.
 */
async function mailing(
  submitId: string,
  known: { _id: string; name?: string }[],
  teamIds: string[],
  informs: boolean,
  actionFor: (informCustomer: boolean) => ProposalAction
): Promise<{ lines: ProposalLine[]; action: ProposalAction }> {
  const audience = await bookingMailAudience(submitId, teamIds);
  if (!audience) {
    return {
      lines: [
        {
          label: say("E-Mail"),
          value: say(
            "Niemand bekommt eine; E-Mails zu Terminen sind ausgeschaltet."
          ),
        },
      ],
      action: actionFor(informs),
    };
  }
  const { hasCustomer } = audience;
  return {
    lines: cardLines(
      {
        label: say("E-Mail bekommen"),
        value: [
          ...audience.teamIds.map((teamId) => teamName(known, teamId)),
          say("das Büro"),
        ].join(", "),
      },
      hasCustomer
        ? {
            label: say("Kunde"),
            value: informs ? "yes" : "no",
            edit: {
              field: "customer",
              type: "choice",
              options: [
                {
                  value: "yes",
                  label: say("Bekommt eine E-Mail"),
                  action: actionFor(true),
                },
                {
                  value: "no",
                  label: say("Bekommt keine E-Mail"),
                  action: actionFor(false),
                },
              ],
            },
          }
        : {
            label: say("Kunde"),
            value: say(
              "Es ist keine E-Mail-Adresse bekannt. Bitte selbst anrufen."
            ),
          }
    ),
    action: actionFor(informs),
  };
}

/** What stands on the card about a free slot. */
const slotLines = (
  slot: FreeSlot,
  free: Awaited<ReturnType<typeof freeDaysOf>>
): ProposalLine[] =>
  cardLines(
    !!free.services && {
      label: say("Leistungen"),
      value: free.services.all
        .filter(
          ({ key }) =>
            !free.services?.chosen.length || free.services.chosen.includes(key)
        )
        .map(({ name }) => name)
        .join(", "),
    },
    { label: say("Wann"), value: whenOf(slot) },
    { label: say("Dauer"), value: say(formatDays(slot.workingDays.length)) },
    {
      label: say("Team"),
      value: slot.teamIds
        .map((teamId) => teamName(free.teams, teamId))
        .join(", "),
    },
    free.isPowerMissing && {
      label: say("Achtung"),
      value: say(
        "Die Größe der Anlage (kWp) fehlt, die Dauer ist nur geschätzt."
      ),
    },
    !!free.services?.missing.length && {
      label: say("Es fehlt"),
      value: say(
        `${free.services.missing.join(", ")}. Die Dauer ist nur geschätzt.`
      ),
    },
    !!free.uncoverable.length && {
      label: say("Kein Team für"),
      value: free.uncoverable.map((need) => say(need)).join(", "),
    }
  );

/**
 * Exactly the teams of the card. Two teams the calendar has put together
 * share the work by what they can do; named one by one they would share the
 * days instead, so there only the first one is held.
 */
const teamsFor = (slot: FreeSlot, named: readonly string[] | undefined) =>
  named?.length || slot.teamIds.length === 1
    ? { teamIds: slot.teamIds.map(String) }
    : { preferredTeamId: String(slot.teamIds[0]) };

function reservationEnd(
  start: string,
  wanted: string | undefined,
  holdDays: number | null
): string {
  const latest = latestReservationEnd(start);
  const end = wanted ?? defaultReservationEnd(start, holdDays ?? 7);
  if (!latest || !end || end > latest || end < todayInVienna()) {
    throw new ToolError(
      "Eine Reservierung endet frühestens heute und spätestens am Tag vor der Montage."
    );
  }
  return end;
}

export const planBooking = proposeTool({
  name: "termin_planen",
  description:
    "Karte: einen Montagetermin reservieren oder fix planen. Das Büro darf beides; ein Montageteam darf nur für sich selbst reservieren. `beginn` muss ein Tag aus freie_tage sein. Teams, Geräte und besetzte Tage prüft die Anwendung vorher; auf der Karte steht, wer eine E-Mail bekommt.",
  input: z.object({
    anfrage,
    beginn: day("Erster Montagetag"),
    art: z
      .enum(["reservieren", "fix"])
      .describe("reservieren = halten, bis der Kunde bestellt"),
    reserviert_bis: day(
      "Letzter Tag der Reservierung; ohne Angabe wie eingestellt"
    ).optional(),
    leistungen: serviceNames
      .optional()
      .describe(
        "Nur wenn der Termin einen Teil der Arbeit betrifft, wie in `aufteilung` von freie_tage"
      ),
    teams,
    geraete,
    kunde_informieren,
  }),
  status: "Prüft den Termin …",
  async run(input, context: ToolContext) {
    const { submitId, booking, canReserve, about } = await openBooking(
      context,
      input.anfrage
    );
    const { ctx } = await allowed(requireMontageViewer(context.req));
    const reserves = input.art === "reservieren";
    if (!ctx.isMontageAdmin && !reserves) {
      throw new ToolError(
        "Fix planen kann nur das Büro. Ein Montageteam kann reservieren."
      );
    }
    if (reserves && !(await isFeatureOn("bookingHold"))) {
      throw new ToolError("Reservieren ist ausgeschaltet.");
    }
    if (booking) {
      throw new ToolError(
        ctx.isMontageAdmin
          ? HAS_BOOKING
          : "Diese Anfrage hat schon einen Termin. Ändern kann ihn nur das Büro."
      );
    }
    if (!ctx.isMontageAdmin && !canReserve) {
      throw new ToolError(
        "Für diese Anfrage kann diese Person nicht reservieren."
      );
    }
    await checkAddress(submitId);
    const named = ctx.isMontageAdmin ? input.teams : undefined;
    const { slot, free } = await slotOn(
      context,
      submitId,
      input.beginn,
      named,
      input.leistungen
    );
    const serviceKeys = chosenInProject(
      input.leistungen ?? [],
      free.services?.all
    ).map(({ key }) => key);
    const equipmentIds = ctx.isMontageAdmin ? (input.geraete ?? []) : [];
    const equipment = await equipmentFor(
      context,
      submitId,
      equipmentIds,
      slot.workingDays
    );
    const until = reserves
      ? reservationEnd(slot.startDate, input.reserviert_bis, free.holdDays)
      : null;
    const { lines, action } = await mailing(
      submitId,
      free.teams,
      slot.teamIds.map(String),
      input.kunde_informieren !== false,
      (informCustomer) =>
        proposalAction(
          "bookingPlan",
          {},
          {
            submitId,
            startDate: slot.startDate,
            // The route takes the own team of a Monteur by itself.
            ...(ctx.isMontageAdmin ? teamsFor(slot, named) : {}),
            ...(until ? { reservedUntil: until } : {}),
            ...(equipmentIds.length ? { equipmentIds } : {}),
            ...(serviceKeys.length ? { serviceKeys } : {}),
            informCustomer,
          }
        )
    );
    return {
      title: say(until ? "Termin reservieren" : "Termin fix planen"),
      lines: cardLines(
        about,
        slotLines(slot, free),
        { label: say("Geräte"), value: equipment },
        !!until && {
          label: say("Reserviert bis"),
          value: say(`${dayLabel(until)}, danach sind die Tage wieder frei`),
        },
        lines
      ),
      action,
    };
  },
});

export const moveBooking = proposeTool({
  name: "termin_verschieben",
  description:
    "Karte: den Termin einer Anfrage auf andere Tage legen. Nur für das Büro. Ohne `teams` bleibt das Team; ist es nicht frei, sagt das Werkzeug, wann. Ohne `geraete` bleiben die Geräte. Eine Reservierung bleibt eine.",
  input: z.object({
    anfrage,
    beginn: day("Neuer erster Montagetag"),
    teams,
    geraete,
    kunde_informieren,
  }),
  status: "Prüft den neuen Termin …",
  async run(input, context: ToolContext) {
    const { submitId, booking, about } = await openBooking(
      context,
      input.anfrage
    );
    await allowed(requireMontageAdmin(context.req));
    if (!booking) throw new ToolError(NO_BOOKING);
    await checkAddress(submitId);
    const before = teamIdsOf(booking);
    const named = input.teams ?? (before.length === 1 ? before : undefined);
    const { slot, free } = await slotOn(context, submitId, input.beginn, named);
    if (
      slot.startDate === booking.startDate &&
      slot.endDate === booking.endDate &&
      slot.teamIds.map(String).sort().join() === before.sort().join()
    ) {
      throw new ToolError("Der Termin ist schon an diesen Tagen.");
    }
    const stored = await Booking.findById(booking._id)
      .select({ equipmentIds: 1 })
      .lean<{ equipmentIds?: unknown[] }>();
    const equipment = await equipmentFor(
      context,
      submitId,
      input.geraete ?? (stored?.equipmentIds ?? []).map(String),
      slot.workingDays
    );
    const until =
      booking.status === "reserved"
        ? reservationEnd(
            slot.startDate,
            booking.reservedUntil < slot.startDate
              ? booking.reservedUntil
              : undefined,
            free.holdDays
          )
        : null;
    const after = slot.teamIds.map(String);
    const { lines, action } = await mailing(
      submitId,
      [...free.teams, ...(booking.teams ?? [])],
      Array.from(new Set([...after, ...before])),
      input.kunde_informieren !== false,
      (informCustomer) =>
        proposalAction(
          "bookingMove",
          {},
          {
            submitId,
            startDate: slot.startDate,
            ...teamsFor(slot, named),
            ...(until ? { reservedUntil: until } : {}),
            ...(input.geraete ? { equipmentIds: input.geraete } : {}),
            informCustomer,
          }
        )
    );
    return {
      title: say(until ? "Reservierung verschieben" : "Termin verschieben"),
      lines: cardLines(
        about,
        {
          label: say("Bisher"),
          value: `${whenOf(booking)}, ${teamsOf(booking)}`,
        },
        slotLines(slot, free),
        { label: say("Geräte"), value: equipment },
        !!until && {
          label: say("Reserviert bis"),
          value: say(dayLabel(until) ?? ""),
        },
        lines
      ),
      action,
    };
  },
});

export const cancelBookingCard = proposeTool({
  name: "termin_absagen",
  description:
    "Karte: den Termin oder die Reservierung einer Anfrage absagen; die Tage sind dann wieder frei. Das Büro darf jeden absagen, ein Montageteam nur, was es selbst reserviert hat.",
  input: z.object({ anfrage, kunde_informieren }),
  status: "Prüft den Termin …",
  async run(input, context: ToolContext) {
    const { submitId, booking, about } = await openBooking(
      context,
      input.anfrage
    );
    const { ctx } = await allowed(requireMontageViewer(context.req));
    if (!booking) throw new ToolError(NO_BOOKING);
    const bookingId = String(booking._id);
    if (!(await mayCancel(ctx, bookingId))) {
      throw new ToolError("Diesen Termin kann nur das Büro absagen.");
    }
    const { lines, action } = await mailing(
      submitId,
      booking.teams ?? [],
      teamIdsOf(booking),
      input.kunde_informieren !== false,
      (informCustomer) =>
        proposalAction("bookingCancel", { bookingId }, { informCustomer })
    );
    return {
      title: say(
        booking.status === "reserved"
          ? "Reservierung absagen"
          : "Termin absagen"
      ),
      lines: cardLines(
        about,
        { label: say("Termin"), value: whenOf(booking) },
        { label: say("Team"), value: teamsOf(booking) },
        lines
      ),
      action,
    };
  },
});

export const confirmBooking = proposeTool({
  name: "termin_fix_machen",
  description:
    "Karte: aus der Reservierung einer Anfrage einen fixen Termin machen, wenn der Kunde bestellt hat. Nur für das Büro.",
  input: z.object({ anfrage }),
  status: "Prüft die Reservierung …",
  async run(input, context: ToolContext) {
    const { submitId, booking, about } = await openBooking(
      context,
      input.anfrage
    );
    await allowed(requireMontageAdmin(context.req));
    if (!booking) throw new ToolError(NO_BOOKING);
    if (booking.status !== "reserved") {
      throw new ToolError("Dieser Termin ist schon fix.");
    }
    const [audience, stored] = await Promise.all([
      bookingMailAudience(submitId, teamIdsOf(booking)),
      Booking.findById(booking._id)
        .select({ informCustomer: 1 })
        .lean<{ informCustomer?: boolean }>(),
    ]);
    const isCustomerTold =
      audience?.hasCustomer && stored?.informCustomer !== false;
    return {
      title: say("Termin fix machen"),
      lines: cardLines(
        about,
        { label: say("Termin"), value: whenOf(booking) },
        { label: say("Team"), value: teamsOf(booking) },
        {
          label: say("E-Mail bekommen"),
          value: audience
            ? [
                isCustomerTold && say("der Kunde"),
                ...audience.teamIds.map((teamId) =>
                  teamName(booking.teams ?? [], teamId)
                ),
                say("das Büro"),
              ]
                .filter(Boolean)
                .join(", ")
            : say("Niemand; E-Mails zu Terminen sind ausgeschaltet."),
        }
      ),
      action: proposalAction("bookingConfirm", {
        bookingId: String(booking._id),
      }),
    };
  },
});

export const answerBooking = proposeTool({
  name: "termin_antworten",
  description:
    "Karte: Das Montageteam sagt für einen Termin zu oder ab. Ein Monteur antwortet für sein eigenes Team; das Büro kann eintragen, was es am Telefon gehört hat. Eine Absage braucht einen Grund und ändert am Kalender nichts: Das Büro entscheidet dann.",
  input: z.object({
    anfrage,
    zusage: z.boolean(),
    grund: z.string().optional().describe("Nötig bei einer Absage"),
    team: id("Nur für das Büro, wenn mehrere Teams kommen").optional(),
  }),
  status: "Prüft den Termin …",
  async run(input, context: ToolContext) {
    const { booking, about } = await openBooking(context, input.anfrage);
    const { ctx } = await allowed(requireMontageViewer(context.req));
    if (!(await isFeatureOn("teamConfirmation"))) {
      throw new ToolError("Zu- und Absagen der Teams sind ausgeschaltet.");
    }
    if (!booking) throw new ToolError(NO_BOOKING);
    const teamIds = teamIdsOf(booking);
    const teamId = ctx.isMontageAdmin
      ? (input.team ?? (teamIds.length === 1 ? teamIds[0] : undefined))
      : (ctx.montageTeamId ?? undefined);
    if (!teamId) {
      throw new ToolError(
        "Es kommen mehrere Teams. Frag, welches gemeint ist."
      );
    }
    if (!teamIds.includes(teamId)) {
      throw new ToolError("Dieses Team ist bei dem Termin nicht eingeteilt.");
    }
    const reason = input.grund?.trim() ?? "";
    if (!input.zusage && !reason) {
      throw new ToolError("Frag kurz, warum es nicht geht.");
    }
    return {
      title: say(input.zusage ? "Termin zusagen" : "Termin absagen (Team)"),
      lines: cardLines(
        about,
        { label: say("Termin"), value: whenOf(booking) },
        { label: say("Team"), value: teamName(booking.teams ?? [], teamId) },
        !input.zusage && {
          label: say("Grund"),
          value: reason,
          edit: { field: "reason", type: "longText", maxLength: MAX_REASON },
        },
        !input.zusage && {
          label: say("Danach"),
          value: say("Das Büro wird verständigt und entscheidet."),
        }
      ),
      action: proposalAction(
        "bookingAnswer",
        { bookingId: String(booking._id) },
        {
          accepted: input.zusage,
          ...(input.zusage ? {} : { reason }),
          ...(ctx.isMontageAdmin ? { teamId } : {}),
        }
      ),
    };
  },
});

export const exchangeTeam = proposeTool({
  name: "team_tauschen",
  description:
    "Karte: An denselben Tagen kommt ein anderes Team. Nur für das Büro. Die Karte bietet die Teams an, die an diesen Tagen frei sind.",
  input: z.object({
    anfrage,
    von: id("Team, das nicht kommt; nötig, wenn es mehrere sind").optional(),
    zu: id("Team, das stattdessen kommt").optional(),
  }),
  status: "Sucht freie Teams …",
  async run(input, context: ToolContext) {
    const { booking, about } = await openBooking(context, input.anfrage);
    await allowed(requireMontageAdmin(context.req));
    if (!booking) throw new ToolError(NO_BOOKING);
    const teamIds = teamIdsOf(booking);
    const fromTeamId =
      input.von ?? (teamIds.length === 1 ? teamIds[0] : undefined);
    if (!fromTeamId || !teamIds.includes(fromTeamId)) {
      throw new ToolError("Frag, welches Team getauscht werden soll.");
    }
    const bookingId = String(booking._id);
    const free = await readRoute<SubstituteTeam[]>(context, substitutesRoute, {
      path: `montage/bookings/${bookingId}/response`,
      params: { id: bookingId },
      query: { teamId: fromTeamId },
    });
    if (!free.length) {
      throw new ToolError("An diesen Tagen ist kein anderes Team frei.");
    }
    const next = input.zu ? free.find(({ _id }) => _id === input.zu) : free[0];
    if (!next) {
      throw new ToolError(
        "Dieses Team ist an den Tagen nicht frei. Ruf das Werkzeug ohne `zu` auf, dann bietet die Karte die freien Teams an."
      );
    }
    return {
      title: say("Team tauschen"),
      lines: cardLines(
        about,
        { label: say("Termin"), value: whenOf(booking) },
        {
          label: say("Bisher"),
          value: teamName(booking.teams ?? [], fromTeamId),
        },
        {
          label: say("Neu"),
          value: next._id,
          edit: {
            field: "toTeamId",
            type: "choice",
            options: free.map(({ _id, name, lacks }) => ({
              value: _id,
              label: lacks.length
                ? say(`${name} (kann nicht: ${lacks.join(", ")})`)
                : name,
            })),
          },
        },
        (await isFeatureOn("bookingMails")) && {
          label: say("E-Mail bekommen"),
          value: say("Beide Teams. Der Kunde bekommt keine."),
        }
      ),
      action: proposalAction(
        "bookingChange",
        { bookingId },
        { fromTeamId, toTeamId: next._id }
      ),
    };
  },
});

export const chooseDay = proposeTool({
  name: "termin_waehlen",
  description:
    "Karte: Der Kunde wählt oder verschiebt seinen Montagetermin selbst. `beginn` muss ein Tag aus freie_tage sein.",
  input: z.object({
    anfrage,
    beginn: day("Erster Montagetag"),
    team: id("Nur wenn der Kunde ein bestimmtes Team möchte").optional(),
  }),
  status: "Prüft den Termin …",
  async run(input, context: ToolContext) {
    const { submitId, booking, canBook, about } = await openBooking(
      context,
      input.anfrage
    );
    const { role } = await projectOf(context, submitId);
    if (role !== "customer" || !canBook) {
      throw new ToolError(
        "Den Termin vergibt hier das Büro. Schlag eine Nachricht an das Büro vor."
      );
    }
    await checkAddress(submitId);
    const { slot, free } = await slotOn(
      context,
      submitId,
      input.beginn,
      input.team ? [input.team] : undefined
    );
    const audience = await bookingMailAudience(submitId, []);
    return {
      title: say(booking ? "Termin verschieben" : "Termin buchen"),
      lines: cardLines(
        about,
        !!booking && { label: say("Bisher"), value: whenOf(booking) },
        { label: say("Wann"), value: whenOf(slot) },
        {
          label: say("Dauer"),
          value: say(formatDays(slot.workingDays.length)),
        },
        {
          label: say("Team"),
          value: slot.teamIds
            .map((teamId) => teamName(free.teams, teamId))
            .join(", "),
        },
        !!audience?.hasCustomer && {
          label: say("E-Mail"),
          value: say("Sie bekommen eine Bestätigung."),
        }
      ),
      action: proposalAction(
        "customerBooking",
        { submitId },
        { startDate: slot.startDate, teamId: String(slot.teamIds[0]) }
      ),
    };
  },
});

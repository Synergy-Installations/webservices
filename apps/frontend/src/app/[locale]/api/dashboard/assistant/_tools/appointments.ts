import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { z } from "zod";
import { addDays } from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import { formatDays } from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  compact,
  dayLabel,
  linkTo,
  spanLabel,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { GET as availabilityRoute } from "../../montage/availability/route";
import { GET as calendarRoute } from "../../montage/calendar/route";
import { GET as equipmentRoute } from "../../montage/equipment/route";
import { GET as customerDaysRoute } from "../../submits/[id]/booking/availability/route";
import { GET as bookingRoute } from "../../submits/[id]/booking/route";
import {
  ifAllowed,
  projectOf,
  readRoute,
  submitOf,
  type ToolContext,
} from "../_context";
import type { PlannedServices } from "@com.synergy/frontend-backend-dashboard/api/booking";
import { anfrage, day, id } from "./_inputs";
import { chosenInProject, serviceNames } from "./_services";

interface NamedTeam {
  _id: string;
  name?: string;
}

export const teamName = (teams: readonly NamedTeam[], teamId: unknown) =>
  teams.find(({ _id }) => String(_id) === String(teamId))?.name ??
  say("ein anderes Team");

const RESPONSES: Record<string, string> = {
  pending: "Antwort steht aus",
  accepted: "zugesagt",
  declined: "abgesagt",
};

function bookingView(booking: any, teams: readonly NamedTeam[]) {
  return {
    termin: booking._id,
    wann: spanLabel(booking.startDate, booking.endDate),
    tage: booking.workingDays?.length,
    // „Wallbox, 2 Stück“; missing for Photovoltaik.
    umfang: booking.size,
    stand:
      booking.status === "reserved"
        ? `reserviert bis ${dayLabel(booking.reservedUntil) ?? "auf Weiteres"}, noch nicht fix`
        : "fix",
    teams: (booking.teamIds ?? []).map((teamId: unknown) => ({
      team: String(teamId),
      name: teamName(teams, teamId),
      macht: booking.assignments
        ?.find((entry: any) => String(entry.teamId) === String(teamId))
        ?.labels?.join(", "),
      antwort:
        RESPONSES[
          booking.teamResponses?.find(
            (entry: any) => String(entry.teamId) === String(teamId)
          )?.status
        ],
      grund: booking.teamResponses?.find(
        (entry: any) => String(entry.teamId) === String(teamId)
      )?.reason,
    })),
    niemandFuer: booking.uncovered,
    adresse: booking.address,
  };
}

export const readBooking = (context: ToolContext, submitId: string) =>
  readRoute<any>(context, bookingRoute, {
    path: `submits/${submitId}/booking`,
    params: { id: submitId },
  });

/** The appointment of an Anfrage; null: there is none. */
export async function appointmentOf(context: ToolContext, submitId: string) {
  const booking = await readBooking(context, submitId);
  return (
    booking && {
      ...bookingView(booking, booking.teams ?? []),
      link: linkTo.submit(submitId, "montagekalender"),
    }
  );
}

/** The calendar as this person sees it: the office all of it. */
export const readCalendar = (context: ToolContext, from: string, to: string) =>
  readRoute<{ teams: NamedTeam[]; bookings: any[]; blocks: any[] }>(
    context,
    calendarRoute,
    { path: "montage/calendar", query: { from, to } }
  );

/** One entry for each team and reason, not one for each day. */
function blockViews(blocks: readonly any[], teams: readonly NamedTeam[]) {
  interface Block {
    team: string;
    grund: string;
    tage: string[];
  }
  const groups = new Map<string, Block>();
  [...blocks]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .forEach(({ teamId, reason, dateKey }) => {
      const key = `${teamId} ${reason ?? ""}`;
      const group: Block = groups.get(key) ?? {
        team: teamName(teams, teamId),
        grund: reason ?? "gesperrt",
        tage: [],
      };
      group.tage.push(dayLabel(dateKey) ?? dateKey);
      groups.set(key, group);
    });
  return Array.from(groups.values());
}

const MAX_BOOKINGS = 60;

export const listAppointments = readTool({
  name: "termine_lesen",
  description:
    "Montagetermine. Mit `von` und `bis` alle Termine und gesperrten Tage der Teams in dieser Zeit (nur Büro und Montageteams; ein Team sieht nur seine eigenen). Ohne `von` der Termin einer Anfrage. Für freie Tage nimm freie_tage.",
  input: z.object({
    anfrage,
    von: day("Erster Tag").optional(),
    bis: day("Letzter Tag, höchstens 100 Tage nach dem ersten").optional(),
  }),
  status: "Liest die Termine …",
  async run({ anfrage: named, von, bis }, context: ToolContext) {
    if (!von && !bis) {
      const submitId = submitOf(context, named);
      return {
        data: compact({
          anfrage: submitId,
          termin:
            (await appointmentOf(context, submitId)) ?? "Noch kein Termin",
        }),
      };
    }
    const from = von ?? todayInVienna();
    const last = addDays(from, 100);
    const to = !bis || bis > last ? (bis ? last : addDays(from, 14)) : bis;
    const { teams, bookings, blocks } = await readCalendar(context, from, to);
    const sorted = [...bookings]
      .filter((entry) => !named || String(entry.inquiryId) === named)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    return {
      data: compact({
        von: dayLabel(from),
        bis: dayLabel(to),
        anzahl: sorted.length,
        termine: sorted.slice(0, MAX_BOOKINGS).map((booking) => ({
          ...bookingView(booking, teams),
          kunde: booking.customerName,
          anfrage: booking.canOpenSubmit ? String(booking.inquiryId) : null,
          link: booking.canOpenSubmit
            ? linkTo.submit(String(booking.inquiryId), "montagekalender")
            : null,
        })),
        gesperrt: blockViews(blocks, teams),
        teams: teams.map((team) => ({
          team: String(team._id),
          name: team.name,
        })),
        link: "/dashboard/montagekalender",
      }),
    };
  },
});

export interface FreeSlot {
  startDate: string;
  endDate: string;
  workingDays: string[];
  teamIds: string[];
}

export interface FreeDays {
  slots: FreeSlot[];
  teams: NamedTeam[];
  /** Last day a reservation can run to, in days from today. */
  holdDays: number | null;
  days: number | null;
  /** How the duration comes about; not for the customer. */
  durationLines: string[];
  /** What the appointment is about; null: nobody chose any services. */
  services: PlannedServices | null;
  earliestStart: string;
  leadTimeWeeks: number;
  isPowerMissing: boolean;
  uncoverable: string[];
  /** Null: there is no equipment, or not for this person. */
  equipment: { _id: string; name: string }[] | null;
}

/**
 * Days on which the job can start, worked out by the code of the calendar:
 * for the customer those they may choose themselves, for the office and the
 * Montageteam those of the calendar.
 */
export async function freeDaysOf(
  context: ToolContext,
  submitId: string,
  teamIds: readonly string[] = [],
  /** Names of services: only the appointment for these. */
  wanted: readonly string[] = []
): Promise<FreeDays> {
  const { role, ctx } = await projectOf(context, submitId);
  const isPlanner =
    ctx.isMontageAdmin || (role !== "customer" && !!ctx.montageTeamId);
  if (wanted.length && !isPlanner) {
    throw new ToolError(
      "Einen Termin für einen Teil der Arbeit plant das Büro."
    );
  }
  const planned = (services?: string) =>
    readRoute<any>(context, availabilityRoute, {
      path: "montage/availability",
      query: {
        submitId,
        teamIds: teamIds.length ? teamIds.join(",") : undefined,
        services,
      },
    });
  const inCalendar = async () => {
    const all = await planned();
    if (!wanted.length) return all;
    return planned(
      chosenInProject(wanted, all.services?.all)
        .map(({ key }) => key)
        .join(",")
    );
  };
  const data = isPlanner
    ? await inCalendar()
    : await readRoute<any>(context, customerDaysRoute, {
        path: `submits/${submitId}/booking/availability`,
        params: { id: submitId },
        query: { teamId: teamIds[0] },
      });
  const equipment = ctx.isMontageAdmin
    ? await ifAllowed(
        readRoute<{ _id: string; name: string }[]>(context, equipmentRoute, {
          path: "montage/equipment",
        })
      )
    : null;
  return {
    slots: data.slots,
    teams: isPlanner ? data.capableTeams : data.teams,
    holdDays: data.holdDays ?? null,
    days: data.duration?.days ?? null,
    durationLines: data.duration?.lines ?? [],
    services: data.services ?? null,
    earliestStart: data.earliestStart,
    leadTimeWeeks: data.leadTimeWeeks,
    isPowerMissing: data.isPowerMissing ?? false,
    uncoverable: (data.uncoverable ?? []).map(
      (key: string) => data.requirements?.labels?.[key] ?? key
    ),
    equipment,
  };
}

/** „Wärmepumpe: Team Nord, 3 Tage“, when no team can do all of it. */
const splitView = ({ services }: FreeDays) =>
  services?.split?.map(({ services: part, teams, days }) => ({
    leistungen: part.map(({ name }) => name),
    teams: teams.map(({ name }) => name),
    dauer: formatDays(days),
  }));

const MAX_SLOTS = 12;

export const listFreeDays = readTool({
  name: "freie_tage",
  description:
    "Freie Tage für die Montage einer Anfrage, vom Kalender berechnet: Teams, Dauer, Vorlaufzeit und besetzte Tage sind schon berücksichtigt. Auch für „Wie lange dauert das?“: `dauerEntstehtAus` sagt, wie die Dauer zustande kommt. Kann kein Team alles, steht unter `aufteilung`, welche Termine zusammenpassen; frag dann nach jedem Teil einzeln mit `leistungen`. Nenn nur Tage von hier. Bevor du einen Termin vorschlägst, sieh hier nach.",
  input: z.object({
    anfrage,
    ab: day("Frühester Beginn").optional(),
    bis: day("Spätester Beginn").optional(),
    teams: z
      .array(id("Kennung eines Teams"))
      .max(2)
      .optional()
      .describe("Nur wenn ein bestimmtes Team kommen soll"),
    leistungen: serviceNames
      .optional()
      .describe("Nur für diese Leistungen der Anfrage, als eigener Termin"),
  }),
  status: "Sucht freie Tage …",
  async run(
    { anfrage: named, ab, bis, teams, leistungen },
    context: ToolContext
  ) {
    const submitId = submitOf(context, named);
    const free = await freeDaysOf(context, submitId, teams, leistungen);
    const { services } = free;
    const fitting = free.slots.filter(
      ({ startDate }) => (!ab || startDate >= ab) && (!bis || startDate <= bis)
    );
    if (!free.slots.length && !free.teams.length) {
      throw new ToolError(
        "Es gibt noch kein Montageteam, das diese Arbeit machen kann."
      );
    }
    return {
      data: compact({
        anfrage: submitId,
        leistungen: services?.all
          .filter(
            ({ key }) =>
              !services.chosen.length || services.chosen.includes(key)
          )
          .map(({ name }) => name),
        dauer: free.days ? formatDays(free.days) : null,
        dauerEntstehtAus: services ? free.durationLines : null,
        aufteilung: splitView(free),
        hinweis: [
          free.isPowerMissing &&
            "Die Größe der Anlage (kWp) fehlt, die Dauer ist nur geschätzt.",
          services?.missing.length &&
            `Es fehlt: ${services.missing.join(", ")}. Die Dauer ist nur geschätzt.`,
          free.uncoverable.length &&
            `Kein Team kann: ${free.uncoverable.join(", ")}.`,
          !fitting.length &&
            `In dieser Zeit ist nichts frei. Frühester möglicher Beginn wegen ${free.leadTimeWeeks} Wochen Vorlauf: ${dayLabel(free.earliestStart)}.`,
        ].filter(Boolean),
        freieTage: fitting.slice(0, MAX_SLOTS).map((slot) => ({
          beginn: slot.startDate,
          wann: spanLabel(slot.startDate, slot.endDate),
          teams: slot.teamIds.map((teamId) => ({
            team: String(teamId),
            name: teamName(free.teams, teamId),
          })),
        })),
        weitereTage: Math.max(0, fitting.length - MAX_SLOTS) || null,
        reservierungHoechstensTage: free.holdDays,
        teams: free.teams.map((team) => ({
          team: String(team._id),
          name: team.name,
        })),
        geraete: free.equipment?.map((entry) => ({
          geraet: entry._id,
          name: entry.name,
        })),
        link: linkTo.submit(submitId, "montagekalender"),
      }),
    };
  },
});

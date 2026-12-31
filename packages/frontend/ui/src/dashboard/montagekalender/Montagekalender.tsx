"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  dateFnsLocalizer,
  EventProps,
  Views,
  View,
  type Formats,
} from "react-big-calendar";
import {
  format,
  parse,
  startOfWeek,
  getDay,
  endOfWeek,
  startOfMonth,
  endOfMonth,
} from "date-fns";
import { de } from "date-fns/locale";
import { CalendarPlus, Ban, Link2 } from "lucide-react";
import { usePageTitle } from "../shared/page/usePageTitle";
import { HelpLink } from "../daily/help/HelpLink";
import { CalendarSyncModal } from "./CalendarSyncModal";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  useGetTeamsQuery,
  useAddTeamMutation,
} from "@com.synergy/frontend-backend-dashboard/teamApi";
import {
  CalendarBooking,
  useGetCalendarQuery,
} from "@com.synergy/frontend-backend-dashboard/calendarApi";
import {
  useCreateBlockMutation,
  useDeleteBlockMutation,
} from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { contrastToWhite } from "@com.synergy/frontend-backend-dashboard/companies/look";
import { AppointmentList } from "../calendar/AppointmentList";
import {
  eventPrefix,
  oneYearAfter,
  powerLabel,
} from "../calendar/bookingTexts";
import { JobCard } from "../calendar/JobCard";
import { PlanModal } from "../calendar/PlanModal";
import { PanelRow, SidePanel } from "../calendar/SidePanel";
import {
  buttonClasses,
  inputClasses,
  linkClasses,
} from "../shared/page/classes";
import { formatDateKey } from "../../shared/montage/MontageSlotCalendar";

import "react-big-calendar/lib/css/react-big-calendar.css";
import { useLanguage, useT } from "../shared/language/useT";

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (date: Date) => startOfWeek(date, { weekStartsOn: 1 }),
  getDay,
  locales: { de },
});

/** The hours look the same in both languages. */
const CLOCK: Formats = {
  timeGutterFormat: "HH:mm",
  eventTimeRangeFormat: ({ start, end }, culture, local) =>
    `${local!.format(start, "HH:mm", culture)} – ${local!.format(end, "HH:mm", culture)}`,
};

const toKey = (d: Date) => format(d, "yyyy-MM-dd");
/** "YYYY-MM-DD" + hour → local Date (installs are shown as an 08–16 block). */
const keyToDate = (key: string, hour: number) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, hour);
};

interface CalEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  resourceId: string;
  type: "booking" | "block";
  color: string;
  booking?: CalendarBooking;
  block?: any;
  /** Colours of the Geräte that come along. */
  equipment?: { name: string; color: string }[];
}

/** The own appointments fit a phone better as a list. */
const startsAsList = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(max-width: 767px)").matches;

/* eslint-disable-next-line */
export interface MontagekalenderProps {}

export const Montagekalender = (props: MontagekalenderProps) => {
  const t = useT();
  usePageTitle(t("Montagekalender"));
  const access = useAccess();
  if (access.isLoading) {
    return (
      <p className="mt-16 p-4 text-sm text-gray-600">{t("Wird geladen…")}</p>
    );
  }
  if (!access.canViewMontageCalendar) {
    return (
      <div className="mx-auto mt-16 max-w-lg p-4 text-sm text-gray-600">
        <h1 className="mb-2 text-2xl font-bold text-gray-900">
          {t("Montagekalender")}
        </h1>
        {t(
          "Der Montagekalender ist nur für Administratoren und freigegebene Montageteams sichtbar."
        )}{" "}
        <Link
          href="/dashboard/montageteam"
          className="text-cyan-700 hover:underline"
        >
          {t("Als Montageteam registrieren")}
        </Link>
      </div>
    );
  }
  return (
    <MontagekalenderView
      isAdmin={access.isMontageAdmin}
      ownTeamName={access.me?.montageTeam?.name}
      ownTeamId={access.me?.montageTeam?._id}
      ownTeamInactive={
        !access.isMontageAdmin && access.me?.montageTeam?.active === false
      }
    />
  );
};

function MontagekalenderView({
  isAdmin,
  ownTeamName,
  ownTeamId,
  ownTeamInactive,
}: {
  isAdmin: boolean;
  ownTeamName?: string;
  ownTeamId?: string;
  ownTeamInactive?: boolean;
}) {
  const t = useT();
  const language = useLanguage();
  const [view, setView] = useState<View>(Views.MONTH);
  const [date, setDate] = useState<Date>(new Date());
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [showsList, setShowsList] = useState(startsAsList);
  const [openBlock, setOpenBlock] = useState<any>(null);
  const [openJob, setOpenJob] = useState<{
    booking: CalendarBooking;
    teamId: string;
  } | null>(null);
  // `submitId`: move this one; empty: choose the Anfrage first.
  const [plan, setPlan] = useState<{
    submitId?: string;
    teamId?: string;
  } | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);

  // Visible range (from/to as date-keys) for the calendar query — derived from
  // the current date + view so it is correct on first render (react-big-calendar
  // does not fire onRangeChange on mount, only on navigation).
  const range = useMemo(() => {
    const mon = { weekStartsOn: 1 as const };
    if (view === Views.MONTH) {
      return {
        from: toKey(startOfWeek(startOfMonth(date), mon)),
        to: toKey(endOfWeek(endOfMonth(date), mon)),
      };
    }
    if (view === Views.WEEK) {
      return {
        from: toKey(startOfWeek(date, mon)),
        to: toKey(endOfWeek(date, mon)),
      };
    }
    return { from: toKey(date), to: toKey(date) };
  }, [date, view]);

  const { data: teamsRes, isSuccess: teamsLoaded } = useGetTeamsQuery();
  const teams = teamsRes?.data ?? [];
  const today = todayInVienna();
  const calendar = useGetCalendarQuery(
    showsList ? { from: today, to: oneYearAfter(today) } : range
  );
  // The list never shows the month that was open before.
  const shown = showsList ? calendar.currentData : calendar.data;
  const calRes = shown?.success ? shown : undefined;

  const teamById = useMemo(() => {
    const map = new Map<string, any>();
    teams.forEach((t: any) => map.set(String(t._id), t));
    return map;
  }, [teams]);

  const events: CalEvent[] = useMemo(() => {
    const data = calRes?.data;
    if (!data) return [];
    const out: CalEvent[] = [];

    for (const b of data.bookings) {
      const needed = (b.equipmentIds ?? []).map(String);
      const equipment = (data.equipment ?? []).filter((entry) =>
        needed.includes(String(entry._id))
      );
      const color = teamById.get(String(b.teamIds?.[0]))?.color ?? "#0CC0DF";
      for (const teamId of b.teamIds ?? []) {
        for (const day of b.workingDays ?? []) {
          out.push({
            id: `${b._id}-${teamId}-${day}`,
            title: `${eventPrefix(b, String(teamId), { isOffice: isAdmin }, t)}${b.customerName || t("Kunde")} · ${t(powerLabel(b.kWp))}`,
            start: keyToDate(day, 8),
            end: keyToDate(day, 16),
            resourceId: String(teamId),
            type: "booking",
            color,
            booking: b,
            equipment,
          });
        }
      }
    }

    for (const bl of data.blocks as any[]) {
      out.push({
        id: `block-${bl._id}`,
        title: t(
          bl.source === "external"
            ? "Blockiert (eigener Kalender)"
            : bl.reason
              ? `Blockiert: ${bl.reason}`
              : "Blockiert"
        ),
        start: keyToDate(bl.dateKey, 8),
        end: keyToDate(bl.dateKey, 16),
        resourceId: String(bl.teamId),
        type: "block",
        color: "#9CA3AF",
        block: bl,
      });
    }

    if (teamFilter !== "all") {
      return out.filter((e) => e.resourceId === teamFilter);
    }
    return out;
  }, [calRes, teamById, teamFilter, isAdmin, t]);

  // What is open follows the calendar, so a saved change shows at once.
  const job = openJob && {
    ...openJob,
    booking:
      calRes?.data.bookings.find(
        (b) => String(b._id) === String(openJob.booking._id)
      ) ?? openJob.booking,
  };

  const resources = useMemo(() => {
    const list =
      teamFilter === "all"
        ? teams
        : teams.filter((t: any) => String(t._id) === teamFilter);
    return list.map((t: any) => ({
      resourceId: String(t._id),
      resourceTitle: t.name,
    }));
  }, [teams, teamFilter]);

  return (
    <div className="mt-12 flex flex-col gap-3 p-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-bold">
            {t("Montagekalender")}
            {!isAdmin && ownTeamName && (
              <span className="ml-2 text-base font-normal text-gray-500">
                · {ownTeamName}
              </span>
            )}
          </h1>
          <HelpLink />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              aria-label={t("Team")}
              className={`${inputClasses} !w-auto`}
            >
              <option value="all">{t("Alle Teams")}</option>
              {teams.map((t: any) => (
                <option key={t._id} value={String(t._id)}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setSyncOpen(true)}
            disabled={teams.length === 0}
            className={buttonClasses("secondary")}
          >
            <Link2 className="h-4 w-4" /> {t("Kalender verbinden")}
          </button>
          <button
            type="button"
            onClick={() => setBlockOpen(true)}
            className={buttonClasses("secondary")}
          >
            <Ban className="h-4 w-4" /> {t("Blockieren")}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setPlan({})}
              className={buttonClasses("primary")}
            >
              <CalendarPlus className="h-4 w-4" /> {t("Termin planen")}
            </button>
          )}
        </div>
      </div>

      {!teamsLoaded && (
        <p className="text-xs text-gray-600">{t("Teams werden geladen…")}</p>
      )}
      {isAdmin && teamsLoaded && teams.length === 0 && <TeamBootstrap />}

      {ownTeamInactive && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {t(
            "Ihr Team ist noch nicht für Kundenbuchungen freigeschaltet. Tragen Sie bitte zuerst Ihre Abwesenheiten ein („Blockieren“ oder „Kalender verbinden“) – das Büro schaltet Sie danach frei."
          )}
        </p>
      )}

      <div role="group" aria-label={t("Ansicht")} className="flex gap-2">
        {(
          [
            [t("Liste"), true],
            [t("Kalender"), false],
          ] as const
        ).map(([label, isList]) => (
          <button
            key={label}
            type="button"
            aria-pressed={showsList === isList}
            onClick={() => setShowsList(isList)}
            className={buttonClasses(
              showsList === isList ? "secondary" : "quiet",
              showsList === isList ? "!border-cyan-700 !bg-cyan-50" : ""
            )}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {calendar.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t("Die Termine konnten nicht geladen werden.")}{" "}
          <button
            type="button"
            onClick={() => calendar.refetch()}
            className={linkClasses}
          >
            {t("Noch einmal versuchen")}
          </button>
        </p>
      )}

      {showsList &&
        (calRes ? (
          <AppointmentList
            bookings={calRes.data.bookings}
            equipment={calRes.data.equipment ?? []}
            teamId={
              isAdmin
                ? teamFilter === "all"
                  ? undefined
                  : teamFilter
                : ownTeamId
            }
            today={today}
            isOffice={isAdmin}
            onOpen={(booking, teamId) => setOpenJob({ booking, teamId })}
          />
        ) : (
          !calendar.isError && (
            <p role="status" className="text-sm text-gray-600">
              {t("Termine werden geladen…")}
            </p>
          )
        ))}

      {!showsList && teams.length > 0 && <Legend teams={teams} />}

      {!showsList && (
        <div
          className="rounded-xl border border-gray-200 bg-white p-2"
          style={{ height: "70vh" }}
        >
          <Calendar<CalEvent, { resourceId: string; resourceTitle: string }>
            localizer={localizer}
            // Without words of its own for "en" date-fns writes English.
            culture={language}
            formats={CLOCK}
            events={events}
            view={view}
            onView={setView}
            date={date}
            onNavigate={setDate}
            views={[Views.DAY, Views.WEEK, Views.MONTH]}
            resources={
              view === Views.DAY && resources.length > 0 ? resources : undefined
            }
            resourceIdAccessor="resourceId"
            resourceTitleAccessor="resourceTitle"
            onSelectEvent={(e) =>
              e.booking
                ? setOpenJob({ booking: e.booking, teamId: e.resourceId })
                : setOpenBlock(e.block)
            }
            components={{ event: EventLabel }}
            min={new Date(1970, 0, 1, 6, 0)}
            max={new Date(1970, 0, 1, 20, 0)}
            eventPropGetter={(e) => ({
              style:
                e.booking?.status === "reserved"
                  ? {
                      backgroundColor: "#FFFFFF",
                      border: `2px dashed ${e.color}`,
                      color: "#111827",
                    }
                  : {
                      backgroundColor: e.color,
                      borderColor: e.color,
                      color:
                        contrastToWhite(e.color) < 4.5 ? "#111827" : "#FFFFFF",
                      opacity: e.type === "block" ? 0.6 : 1,
                    },
            })}
            messages={{
              today: t("Heute"),
              previous: t("Zurück"),
              next: t("Weiter"),
              day: t("Tag"),
              week: t("Woche"),
              month: t("Monat"),
              noEventsInRange: t("Keine Termine in diesem Zeitraum."),
            }}
          />
        </div>
      )}

      {!showsList && calendar.isFetching && (
        <p role="status" className="text-xs text-gray-600">
          {t("Kalender wird geladen…")}
        </p>
      )}

      {job && (
        <JobCard
          key={`${job.booking._id}${job.teamId}`}
          booking={job.booking}
          teamId={job.teamId}
          teams={teams}
          equipment={calRes?.data.equipment ?? []}
          isOffice={isAdmin}
          onChange={() => {
            setPlan({
              submitId: String(job.booking.inquiryId),
              teamId: job.teamId,
            });
            setOpenJob(null);
          }}
          onClose={() => setOpenJob(null)}
        />
      )}
      {openBlock && (
        <BlockCard
          block={openBlock}
          team={
            teamById.get(String(openBlock.teamId))?.name ?? t("Montageteam")
          }
          onClose={() => setOpenBlock(null)}
        />
      )}
      {isAdmin && plan && (
        <PlanModal
          lockedSubmitId={plan.submitId}
          isMove={!!plan.submitId}
          currentTeamId={plan.teamId}
          onClose={() => setPlan(null)}
        />
      )}
      {syncOpen && (
        <CalendarSyncModal teams={teams} onClose={() => setSyncOpen(false)} />
      )}
      {blockOpen && (
        <BlockModal teams={teams} onClose={() => setBlockOpen(false)} />
      )}
    </div>
  );
}

/** Title with a dot for each Gerät. */
const EventLabel = ({ event, title }: EventProps<CalEvent>) => (
  <span title={String(title)}>
    {event.equipment?.map((entry) => (
      <span
        key={entry.name}
        title={entry.name}
        className="mr-1 inline-block h-2.5 w-2.5 rounded-full border border-white"
        style={{ backgroundColor: entry.color }}
      />
    ))}
    {title}
  </span>
);

/* ---------- One blocked day ---------- */
function BlockCard({
  block,
  team,
  onClose,
}: {
  block: any;
  team: string;
  onClose: () => void;
}) {
  const t = useT();
  const [deleteBlock, { isLoading, isError }] = useDeleteBlockMutation();
  return (
    <SidePanel title={t("Blockierung")} onClose={onClose}>
      <PanelRow label={t("Team")}>{team}</PanelRow>
      <PanelRow label={t("Tag")}>{formatDateKey(block.dateKey)}</PanelRow>
      {block.reason && <PanelRow label={t("Grund")}>{block.reason}</PanelRow>}
      {block.source === "external" ? (
        <p className="mt-3 text-sm text-gray-600">
          {t(
            "Dieser Tag kommt aus dem verbundenen Kalender des Teams. Zum Freigeben den Termin dort löschen – die Änderung wird automatisch übernommen."
          )}
        </p>
      ) : (
        <button
          type="button"
          disabled={isLoading}
          onClick={async () => {
            const result = await deleteBlock(String(block._id));
            if (!("error" in result)) onClose();
          }}
          className={buttonClasses("danger", "mt-3 w-full")}
        >
          {t("Blockierung aufheben")}
        </button>
      )}
      {isError && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t("Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.")}
        </p>
      )}
    </SidePanel>
  );
}

/* ---------- Colour legend ---------- */
function Legend({ teams }: { teams: any[] }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
      <span className="font-medium text-gray-500">{t("Legende:")}</span>
      {teams.map((t: any) => (
        <span key={t._id} className="inline-flex items-center gap-1">
          <span
            className="inline-block h-3 w-3 rounded-sm"
            style={{ backgroundColor: t.color ?? "#0CC0DF" }}
          />
          {t.name}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span
          className="inline-block h-3 w-3 rounded-sm"
          style={{ backgroundColor: "#9CA3AF" }}
        />
        {t("Blockiert")}
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="inline-block h-3 w-3 rounded-sm border-2 border-dashed border-gray-500" />
        {t("Reserviert")}
      </span>
    </div>
  );
}

/* ---------- Team bootstrap (shown when no teams exist yet) ---------- */
function TeamBootstrap() {
  const t = useT();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#0CC0DF");
  const [addTeam, { isLoading }] = useAddTeamMutation();

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-synergy-light-grey bg-gray-50 p-3">
      <p className="text-sm font-medium text-gray-700">
        {t("Noch keine Montageteams. Legen Sie das erste Team an:")}
      </p>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label={t("Name des Teams")}
        placeholder={t("Team-Name")}
        className={`${inputClasses} sm:!w-auto`}
      />
      <input
        type="color"
        aria-label={t("Farbe des Teams")}
        value={color}
        onChange={(e) => setColor(e.target.value)}
        className="h-9 w-12 rounded border border-synergy-light-grey"
      />
      <button
        type="button"
        disabled={isLoading || !name}
        onClick={() => {
          addTeam({ name, color });
          setName("");
        }}
        className={buttonClasses("primary")}
      >
        {t("Team anlegen")}
      </button>
    </div>
  );
}

/* ---------- Block creation modal ---------- */
function BlockModal({ teams, onClose }: { teams: any[]; onClose: () => void }) {
  const t = useT();
  const [teamId, setTeamId] = useState(
    teams.length === 1 ? String(teams[0]._id) : ""
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [createBlock, { isLoading }] = useCreateBlockMutation();
  const [error, setError] = useState<string | null>(null);

  return (
    <SidePanel title={t("Team blockieren")} onClose={onClose}>
      <label className="mb-3 block text-sm font-medium text-gray-900">
        {t("Team")}
        <select
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          className={`mt-1 ${inputClasses}`}
        >
          <option value="">{t("Team auswählen…")}</option>
          {teams.map((t: any) => (
            <option key={t._id} value={String(t._id)}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <div className="mb-3 flex flex-wrap gap-2">
        <label className="min-w-0 flex-1 basis-36 text-sm font-medium text-gray-900">
          {t("Von")}
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={`mt-1 ${inputClasses}`}
          />
        </label>
        <label className="min-w-0 flex-1 basis-36 text-sm font-medium text-gray-900">
          {t("Bis")}
          <input
            type="date"
            min={from || undefined}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className={`mt-1 ${inputClasses}`}
          />
        </label>
      </div>
      <label className="mb-3 block text-sm font-medium text-gray-900">
        {t("Grund (freiwillig)")}
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("z. B. Urlaub")}
          className={`mt-1 ${inputClasses}`}
        />
      </label>
      <button
        type="button"
        disabled={isLoading || !teamId || !from || !to}
        onClick={async () => {
          setError(null);
          const res: any = await createBlock({ teamId, from, to, reason });
          if (res?.error) {
            setError(
              res.error?.data?.error === "SLOT_TAKEN"
                ? "Ein Tag im Zeitraum ist bereits belegt."
                : res.error?.data?.error === "range too long"
                  ? "Maximal ein Jahr auf einmal blockieren."
                  : "Blockieren fehlgeschlagen."
            );
          } else {
            onClose();
          }
        }}
        className={buttonClasses("primary", "w-full")}
      >
        {t("Blockieren")}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(error)}
        </p>
      )}
    </SidePanel>
  );
}

export default Montagekalender;

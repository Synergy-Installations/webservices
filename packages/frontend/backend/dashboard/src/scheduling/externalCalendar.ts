import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import mongoose from "mongoose";
import Team from "../db/models/team";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import Booking from "../db/models/booking";
import { findCompany } from "../platform/companies";
import { acrossCompanies, runAsCompany } from "../platform/companyContext";
import { companyIdentity } from "../platform/companyIdentity";
import { formatDay } from "../platform/inputs";
import { OPERATOR_ID } from "../platform/tenant";
import { withSizes } from "../services/serviceStore";
import { getConfig } from "./config";
import { activeBookings } from "./bookingState";
import { addDays, isWorkingDay, todayKey } from "./dates";
import {
  busyDateKeys,
  buildIcs,
  consecutiveRuns,
  parseIcs,
  IcsExportEvent,
} from "./ics";

/**
 * External calendar integration (Leistungspaket 8), provider-agnostic via
 * iCalendar feeds:
 *   - Export: every team has a secret ICS URL with its confirmed bookings.
 *   - Import: a team may store the secret iCal URL of its own calendar; busy
 *     days in it are mirrored as `TeamDayOccupancy` blocks (source "external")
 *     by a Trigger.dev schedule (and on demand from the dashboard).
 */

const FETCH_TIMEOUT_MS = 15_000;
const MAX_ICS_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

/* ------------------------------------------------------------------ */
/* Export                                                             */
/* ------------------------------------------------------------------ */

export function newIcsToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

/** Ensure the team has a feed token; returns it. */
export async function ensureIcsToken(teamId: string): Promise<string> {
  const team = await Team.findById(teamId).select({ icsToken: 1 }).lean<any>();
  if (!team) throw new Error("TEAM_NOT_FOUND");
  if (team.icsToken) return team.icsToken;
  // `icsToken: null` also matches a missing field; the condition keeps two
  // parallel first requests from handing out different tokens.
  await Team.updateOne(
    { _id: teamId, icsToken: null },
    { $set: { icsToken: newIcsToken() } }
  );
  const fresh = await Team.findById(teamId).select({ icsToken: 1 }).lean<any>();
  if (!fresh?.icsToken) {
    // Never hand out ".../ics/undefined.ics".
    throw new Error("ICS_TOKEN_NOT_SAVED");
  }
  return fresh.icsToken;
}

export async function rotateIcsToken(teamId: string): Promise<string> {
  const token = newIcsToken();
  await Team.updateOne({ _id: teamId }, { $set: { icsToken: token } });
  return token;
}

/**
 * Feed for the team behind `token` (null when unknown): confirmed bookings
 * from 60 days ago on, one all-day event per run of consecutive working days.
 *
 * The token is all a calendar program sends. It says which team, the team
 * says which company; everything else happens there.
 */
export async function buildTeamFeed(
  token: string,
  dashboardBaseUrl?: string
): Promise<string | null> {
  if (!token || token.length < 20) return null;
  const team = await acrossCompanies("calendarFeed", () =>
    Team.findOne({ icsToken: token }, "tenantId").lean<{ tenantId?: string }>()
  );
  if (!team) return null;
  const company = await findCompany(team.tenantId ?? OPERATOR_ID);
  if (!company || company.state === "closed") return null;
  return runAsCompany(company.id, () => teamFeed(token, dashboardBaseUrl));
}

async function teamFeed(
  token: string,
  dashboardBaseUrl?: string
): Promise<string | null> {
  const team = await Team.findOne({ icsToken: token }).lean<any>();
  if (!team) return null;

  const since = addDays(todayKey(), -60);
  const bookings = await Booking.find({
    teamIds: team._id,
    ...activeBookings(),
    endDate: { $gte: since },
  })
    .sort({ startDate: 1 })
    .lean<any[]>();

  const { name } = await companyIdentity();
  return buildIcs(
    `${name} – ${team.name}`,
    bookingEvents(await withSizes(bookings), dashboardBaseUrl)
  );
}

/** One all-day event per run of consecutive working days. */
export function bookingEvents(
  bookings: readonly any[],
  dashboardBaseUrl?: string
): IcsExportEvent[] {
  const events: IcsExportEvent[] = [];
  for (const b of bookings) {
    const runs = consecutiveRuns(b.workingDays ?? []);
    const description = [
      b.reservedUntil ? `Reserviert bis ${formatDay(b.reservedUntil)}` : null,
      b.size ? `Umfang: ${b.size}` : b.kWp ? `Leistung: ${b.kWp} kWp` : null,
      b.components?.length ? `Komponenten: ${b.components.join(", ")}` : null,
      b.phone ? `Telefon: ${b.phone}` : null,
      b.email ? `E-Mail: ${b.email}` : null,
      runs.length > 1
        ? `Arbeitstage: ${(b.workingDays ?? []).join(", ")}`
        : null,
    ]
      .filter(Boolean)
      .join("\n");
    runs.forEach(([startKey, endKey], i) => {
      events.push({
        uid: `${b._id}-${i}@montage.synergie.cc`,
        startKey,
        endKey,
        summary: `${b.status === "reserved" ? "Reserviert" : "Montage"}: ${b.customerName || "Kunde"}${b.size ? ` · ${b.size}` : b.kWp ? ` · ${b.kWp} kWp` : ""}`,
        location: b.address,
        description,
        url: dashboardBaseUrl
          ? `${dashboardBaseUrl}/dashboard/submits/${b.inquiryId}/montagekalender`
          : undefined,
        updatedAt: b.updatedAt,
      });
    });
  }
  return events;
}

/* ------------------------------------------------------------------ */
/* Import                                                             */
/* ------------------------------------------------------------------ */

export class ExternalCalendarError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "ExternalCalendarError";
  }
}

/** webcal:// → https://; anything but https is rejected. */
export function normalizeCalendarUrl(raw: string): string {
  const trimmed = raw.trim().replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ExternalCalendarError("INVALID_URL");
  }
  if (url.protocol !== "https:") throw new ExternalCalendarError("HTTPS_ONLY");
  if (url.username || url.password) {
    throw new ExternalCalendarError("INVALID_URL");
  }
  return url.toString();
}

function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe80")
  );
}

/** Refuse URLs that resolve to internal networks (SSRF protection). */
async function assertPublicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = net.isIP(host)
    ? [host]
    : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new ExternalCalendarError("HOST_NOT_ALLOWED");
  }
}

/** Download an ICS feed with timeout, size limit and checked redirects. */
export async function fetchIcs(rawUrl: string): Promise<string> {
  let url = new URL(normalizeCalendarUrl(rawUrl));
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: "text/calendar, */*;q=0.5" },
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new ExternalCalendarError("FETCH_FAILED");
      url = new URL(normalizeCalendarUrl(new URL(location, url).toString()));
      continue;
    }
    if (!res.ok) throw new ExternalCalendarError(`HTTP_${res.status}`);

    const reader = res.body?.getReader();
    if (!reader) throw new ExternalCalendarError("FETCH_FAILED");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ICS_BYTES) {
        await reader.cancel();
        throw new ExternalCalendarError("TOO_LARGE");
      }
      chunks.push(value);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    if (!text.includes("BEGIN:VCALENDAR")) {
      throw new ExternalCalendarError("NOT_A_CALENDAR");
    }
    return text;
  }
  throw new ExternalCalendarError("TOO_MANY_REDIRECTS");
}

export interface SyncResult {
  added: number;
  removed: number;
  conflicts: string[];
}

/**
 * Mirror the busy days of the team's external calendar (from today up to the
 * booking horizon) as external blocks. Manual blocks and bookings are never
 * touched; a busy day that is already booked is reported as a conflict.
 * Status (syncedAt / error / conflicts) is stored on the team.
 */
export async function syncTeamExternalCalendar(
  teamId: string
): Promise<SyncResult> {
  const team = await Team.findById(teamId).lean<any>();
  if (!team) throw new ExternalCalendarError("TEAM_NOT_FOUND");

  const fromKey = todayKey();
  const cfg = await getConfig();
  const toKey = addDays(fromKey, cfg.horizonDays);
  const windowFilter = {
    teamId: team._id,
    type: "block",
    source: "external",
    dateKey: { $gte: fromKey, $lte: toKey },
  };

  // Calendar removed → drop all future external blocks.
  if (!team.externalCalendarUrl) {
    const { deletedCount } = await TeamDayOccupancy.deleteMany(windowFilter);
    await Team.updateOne(
      { _id: team._id },
      {
        $set: {
          externalSyncedAt: null,
          externalSyncError: null,
          externalSyncConflicts: [],
        },
      }
    );
    return { added: 0, removed: deletedCount ?? 0, conflicts: [] };
  }

  try {
    const text = await fetchIcs(team.externalCalendarUrl);
    const busy = busyDateKeys(parseIcs(text), {
      fromKey,
      toKey,
      allDayOnly: team.externalAllDayOnly !== false,
    }).filter((k) => isWorkingDay(k, cfg));
    const busySet = new Set(busy);

    const existing = await TeamDayOccupancy.find(windowFilter)
      .select({ dateKey: 1 })
      .lean<any[]>();
    const existingSet = new Set(existing.map((o) => o.dateKey));

    const toRemove = existing
      .filter((o) => !busySet.has(o.dateKey))
      .map((o) => o._id);
    const { deletedCount } = toRemove.length
      ? await TeamDayOccupancy.deleteMany({ _id: { $in: toRemove } })
      : { deletedCount: 0 };

    // Days of a reservation that has run out are no conflict.
    await TeamDayOccupancy.deleteMany({
      teamId: team._id,
      expiresAt: { $lte: new Date() },
    });
    let added = 0;
    const occupiedByOthers: string[] = [];
    for (const dateKey of busy) {
      if (existingSet.has(dateKey)) continue;
      try {
        await TeamDayOccupancy.create({
          teamId: new mongoose.Types.ObjectId(String(team._id)),
          dateKey,
          type: "block",
          source: "external",
          reason: "Externer Kalender",
        });
        added++;
      } catch (e: any) {
        if (e?.code !== 11000) throw e;
        occupiedByOthers.push(dateKey);
      }
    }

    // Conflicts = busy days that are (or are being) booked for this team.
    const conflicts = occupiedByOthers.length
      ? (
          await TeamDayOccupancy.find({
            teamId: team._id,
            dateKey: { $in: occupiedByOthers },
            type: { $in: ["booking", "hold"] },
          })
            .select({ dateKey: 1 })
            .lean<any[]>()
        )
          .map((o) => o.dateKey)
          .sort()
      : [];

    await Team.updateOne(
      { _id: team._id },
      {
        $set: {
          externalSyncedAt: new Date(),
          externalSyncError: null,
          externalSyncConflicts: conflicts,
        },
      }
    );
    return { added, removed: deletedCount ?? 0, conflicts };
  } catch (error: any) {
    const code =
      error instanceof ExternalCalendarError
        ? error.code
        : error?.name === "TimeoutError"
          ? "TIMEOUT"
          : "FETCH_FAILED";
    // Keep the previously synced blocks — a flaky feed must not free days.
    await Team.updateOne(
      { _id: team._id },
      { $set: { externalSyncError: code } }
    );
    throw new ExternalCalendarError(code);
  }
}

/** Sync every active team that has an external calendar configured. */
export async function syncAllExternalCalendars(): Promise<
  { teamId: string; ok: boolean; result?: SyncResult; error?: string }[]
> {
  const teams = await Team.find({
    active: true,
    externalCalendarUrl: { $type: "string", $ne: "" },
  })
    .select({ _id: 1 })
    .lean<any[]>();

  const results = [];
  for (const t of teams) {
    try {
      const result = await syncTeamExternalCalendar(String(t._id));
      results.push({ teamId: String(t._id), ok: true, result });
    } catch (error: any) {
      results.push({
        teamId: String(t._id),
        ok: false,
        error: String(error?.message ?? error),
      });
    }
  }
  return results;
}

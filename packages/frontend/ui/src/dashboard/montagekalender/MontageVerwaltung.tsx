"use client";

import { useMemo, useState } from "react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ArrowLeft, Check, Search, UserMinus, X } from "lucide-react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  useGetTeamsQuery,
  useAddTeamMutation,
  useUpdateTeamMutation,
} from "@com.synergy/frontend-backend-dashboard/teamApi";
import {
  AdminUser,
  TeamApplication,
  useApproveApplicationMutation,
  useGetAdminUsersQuery,
  useGetApplicationsQuery,
  useRejectApplicationMutation,
  useUpdateAdminUserMutation,
} from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { usePageTitle } from "../shared/page/usePageTitle";
import { HelpLink } from "../daily/help/HelpLink";
import {
  TRADE_GROUP,
  TRADE_GROUP_TITLE,
  TRADE_OPTIONS,
} from "@com.synergy/frontend-backend-dashboard/services/capabilities";
import {
  CapabilityChips,
  useCapabilityCatalog,
  useCapabilityLabel,
} from "../../shared/montage/TeamAssignmentList";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { AskFirst } from "../calendar/AskFirst";
import { EquipmentTab } from "../calendar/EquipmentTab";
import { UserRights } from "./UserRights";
import { useT } from "../shared/language/useT";

type Tab = "antraege" | "teams" | "geraete" | "benutzer";

/**
 * /dashboard/montagekalender/verwaltung — admin area for Montageteams:
 * approve / reject applications, manage teams + members, and (full admins
 * only) manage dashboard rights stored in MongoDB.
 */
export const MontageVerwaltung = () => {
  const t = useT();
  usePageTitle(t("Teams & Anträge"));
  const { isLoading, isAdmin, isMontageAdmin } = useAccess();
  const [tab, setTab] = useState<Tab>("antraege");
  const { isOn } = useFeatures();
  const { data: pendingRes } = useGetApplicationsQuery(
    { status: "pending" },
    { skip: !isMontageAdmin }
  );
  const pendingCount = pendingRes?.data?.length ?? 0;

  if (isLoading) {
    return (
      <p className="mt-16 p-4 text-sm text-gray-600">{t("Wird geladen…")}</p>
    );
  }
  if (!isMontageAdmin) {
    return (
      <p className="mt-16 p-4 text-sm text-gray-600">
        {t("Dieser Bereich ist nur für Administratoren.")}
      </p>
    );
  }

  return (
    <div className="mx-auto mt-12 flex max-w-5xl flex-col break-words gap-4 p-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-bold">{t("Teams & Anträge")}</h1>
          <HelpLink />
        </div>
        <Link
          href="/dashboard/montagekalender"
          className="inline-flex items-center gap-1 text-sm text-cyan-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> {t("Zum Montagekalender")}
        </Link>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-synergy-light-grey">
        <TabButton
          active={tab === "antraege"}
          onClick={() => setTab("antraege")}
        >
          {t("Anträge")}
          {pendingCount > 0 && (
            <span className="ml-1 rounded-full bg-red-500 px-1.5 text-xs text-white">
              {pendingCount}
            </span>
          )}
        </TabButton>
        <TabButton active={tab === "teams"} onClick={() => setTab("teams")}>
          {t("Teams")}
        </TabButton>
        {isOn("equipment") && (
          <TabButton
            active={tab === "geraete"}
            onClick={() => setTab("geraete")}
          >
            {t("Geräte")}
          </TabButton>
        )}
        {isAdmin && (
          <TabButton
            active={tab === "benutzer"}
            onClick={() => setTab("benutzer")}
          >
            {t("Benutzer & Rechte")}
          </TabButton>
        )}
      </div>

      {tab === "antraege" && <ApplicationsTab />}
      {tab === "teams" && <TeamsTab />}
      {tab === "geraete" && isOn("equipment") && <EquipmentTab />}
      {tab === "benutzer" && isAdmin && <UsersTab />}
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Anträge                                                          */
/* ---------------------------------------------------------------- */

function ApplicationsTab() {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const { data, isFetching, isError } = useGetApplicationsQuery(
    showAll ? undefined : { status: "pending" }
  );
  const applications = data?.data ?? [];

  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input
          type="checkbox"
          checked={showAll}
          onChange={(e) => setShowAll(e.target.checked)}
        />
        {t("Auch bearbeitete Anträge anzeigen")}
      </label>
      {isFetching && (
        <p className="text-xs text-gray-600">{t("Wird geladen…")}</p>
      )}
      {isError && !isFetching && <LoadFailed />}
      {!isFetching && !isError && applications.length === 0 && (
        <p className="text-sm text-gray-500">{t("Keine offenen Anträge.")}</p>
      )}
      {applications.map((a) => (
        <ApplicationCard key={a._id} application={a} />
      ))}
    </div>
  );
}

function ApplicationCard({ application: a }: { application: TeamApplication }) {
  const t = useT();
  const { data: teamsRes } = useGetTeamsQuery();
  const teams = teamsRes?.data ?? [];
  const [approve, { isLoading: approving }] = useApproveApplicationMutation();
  const [reject, { isLoading: rejecting }] = useRejectApplicationMutation();
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [name, setName] = useState(a.companyName);
  const [color, setColor] = useState("#0CC0DF");
  const [activate, setActivate] = useState(false);
  const [teamId, setTeamId] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const capLabel = useCapabilityLabel();

  const pending = a.status === "pending";

  return (
    <div className="rounded-xl border border-synergy-light-grey bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 break-words">
          <p className="font-semibold">{a.companyName}</p>
          <p className="text-sm text-gray-600">
            {a.contactName} · {a.email} · {a.phone}
            {t(a.memberCount ? ` · ${a.memberCount} Monteure` : "")}
          </p>
          <p className="text-xs text-gray-600">
            {t(
              `eingereicht am ${new Date(a.createdAt).toLocaleDateString("de-AT")}`
            )}
          </p>
          {a.note && <p className="mt-1 text-sm italic">„{a.note}“</p>}
          <div className="mt-2">
            <span className="mb-1 block text-xs text-gray-500">
              {t("Fähigkeiten:")}
            </span>
            <CapabilityChips
              labels={(a.capabilities ?? []).map(capLabel)}
              empty={t("keine Angabe")}
            />
          </div>
        </div>
        <StatusBadge status={a.status} />
      </div>

      {pending && (
        <div className="mt-3 flex flex-col gap-2 border-t border-synergy-light-grey pt-3 text-sm">
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-1">
              <input
                type="radio"
                checked={mode === "new"}
                onChange={() => setMode("new")}
              />
              {t("Neues Team anlegen")}
            </label>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                checked={mode === "existing"}
                disabled={teams.length === 0}
                onChange={() => setMode("existing")}
              />
              {t("Bestehendem Team zuordnen")}
            </label>
          </div>
          {mode === "new" ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label={t("Name des Teams")}
                placeholder={t("Team-Name")}
                className="rounded-lg border border-synergy-light-grey px-3 py-2"
              />
              <input
                type="color"
                aria-label={t("Farbe des Teams")}
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-9 w-12 rounded border border-synergy-light-grey"
              />
              <label className="flex items-center gap-1 text-gray-600">
                <input
                  type="checkbox"
                  checked={activate}
                  onChange={(e) => setActivate(e.target.checked)}
                />
                {t("sofort für Kundenbuchungen freigeben")}
              </label>
              {!activate && (
                <span className="w-full text-xs text-gray-600">
                  {t(
                    "Das Team sieht den Kalender sofort und kann Abwesenheiten eintragen. Unter „Teams“ auf „aktiv“ stellen, sobald es Termine bekommen soll."
                  )}
                </span>
              )}
            </div>
          ) : (
            <select
              aria-label={t("Team")}
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="rounded-lg border border-synergy-light-grey px-3 py-2"
            >
              <option value="">{t("Team auswählen…")}</option>
              {teams.map((t: any) => (
                <option key={t._id} value={String(t._id)}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={approving || (mode === "new" ? !name.trim() : !teamId)}
              onClick={async () => {
                setError(null);
                const res: any = await approve(
                  mode === "new"
                    ? { id: a._id, mode, name, color, activate }
                    : { id: a._id, mode, teamId }
                );
                if (res?.error) setError("Freigabe fehlgeschlagen.");
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-3 py-2 font-medium text-white disabled:opacity-50"
            >
              <Check className="h-4 w-4" /> {t("Freigeben")}
            </button>
            <input
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              aria-label={t("Begründung (optional, sieht der Antragsteller)")}
              placeholder={t("Begründung (optional, sieht der Antragsteller)")}
              className="min-w-0 flex-1 basis-64 rounded-lg border border-synergy-light-grey px-3 py-2"
            />
            <button
              type="button"
              disabled={rejecting}
              onClick={async () => {
                setError(null);
                const res: any = await reject({
                  id: a._id,
                  reviewNote: rejectNote || undefined,
                });
                if (res?.error) setError("Ablehnen fehlgeschlagen.");
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-2 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <X className="h-4 w-4" /> {t("Ablehnen")}
            </button>
          </div>
          {error && (
            <p role="alert" className="text-red-700">
              {t(error)}
            </p>
          )}
        </div>
      )}
      {!pending && a.reviewNote && (
        <p className="mt-2 text-sm text-gray-500">
          {t(`Begründung: ${a.reviewNote}`)}
        </p>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: TeamApplication["status"] }) {
  const t = useT();
  const map = {
    pending: [t("Offen"), "bg-amber-100 text-amber-800"],
    approved: [t("Freigegeben"), "bg-green-100 text-green-800"],
    rejected: [t("Abgelehnt"), "bg-red-100 text-red-800"],
  } as const;
  const [label, cls] = map[status];
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
      {t(label)}
    </span>
  );
}

/* ---------------------------------------------------------------- */
/* Teams                                                            */
/* ---------------------------------------------------------------- */

function TeamsTab() {
  const t = useT();
  const { data: teamsRes, isLoading, isError } = useGetTeamsQuery();
  const teams = teamsRes?.data ?? [];
  const { data: usersRes } = useGetAdminUsersQuery({
    scope: "privileged",
    limit: 500,
  });
  const users = usersRes?.data ?? [];
  const [addTeam, { isLoading: adding }] = useAddTeamMutation();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#0CC0DF");

  const membersByTeam = useMemo(() => {
    const map = new Map<string, AdminUser[]>();
    users.forEach((u) => {
      if (!u.montageTeamId) return;
      const key = String(u.montageTeamId);
      map.set(key, [...(map.get(key) ?? []), u]);
    });
    return map;
  }, [users]);

  // Active teams without capabilities are never matched automatically.
  const unmatched = teams.filter(
    (t: any) => t.active && !(t.capabilities ?? []).length
  );

  return (
    <div className="flex flex-col gap-3">
      {isLoading && (
        <p role="status" className="text-sm text-gray-600">
          {t("Wird geladen…")}
        </p>
      )}
      {isError && <LoadFailed />}
      {teamsRes && teams.length === 0 && (
        <p className="text-sm text-gray-600">
          {t("Es gibt noch kein Team. Legen Sie unten das erste an.")}
        </p>
      )}
      {unmatched.length > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t(
            `${unmatched.length === 1 ? "1 aktives Team hat" : `${unmatched.length} aktive Teams haben`} noch keine Fähigkeiten hinterlegt und ${unmatched.length === 1 ? "wird" : "werden"} nicht automatisch eingeplant: ${unmatched.map((t: any) => t.name).join(", ")}.`
          )}
        </p>
      )}
      {teams.map((t: any) => (
        <TeamCard
          key={t._id}
          team={t}
          members={membersByTeam.get(String(t._id)) ?? []}
        />
      ))}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-synergy-light-grey bg-gray-50 p-3 text-sm">
        <span className="font-medium text-gray-700">{t("Neues Team:")}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={t("Name des Teams")}
          placeholder={t("Team-Name")}
          className="rounded-lg border border-synergy-light-grey px-3 py-2"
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
          disabled={adding || !name.trim()}
          onClick={async () => {
            await addTeam({ name: name.trim(), color });
            setName("");
          }}
          className="rounded-lg bg-cyan-700 px-3 py-2 font-medium text-white disabled:opacity-50"
        >
          {t("Team anlegen")}
        </button>
      </div>
    </div>
  );
}

function TeamCard({ team, members }: { team: any; members: AdminUser[] }) {
  const t = useT();
  const [updateTeam] = useUpdateTeamMutation();
  const [updateUser, { isLoading: updatingUser }] =
    useUpdateAdminUserMutation();
  const [search, setSearch] = useState("");
  const { data: searchRes, isFetching: searching } = useGetAdminUsersQuery(
    { search },
    { skip: search.trim().length < 2 }
  );
  const candidates = (searchRes?.data ?? []).filter(
    (u) => String(u.montageTeamId ?? "") !== String(team._id)
  );

  return (
    <div className="rounded-xl border border-synergy-light-grey bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          aria-label={t(`Farbe von „${team.name}“`)}
          defaultValue={team.color}
          onBlur={(e) =>
            e.target.value !== team.color &&
            updateTeam({ _id: String(team._id), color: e.target.value })
          }
          className="h-8 w-10 rounded border border-synergy-light-grey"
        />
        <input
          aria-label={t(`Name von „${team.name}“`)}
          defaultValue={team.name}
          onBlur={(e) =>
            e.target.value.trim() &&
            e.target.value !== team.name &&
            updateTeam({ _id: String(team._id), name: e.target.value.trim() })
          }
          className="min-w-0 rounded-lg border border-gray-300 px-2 py-1 font-semibold"
        />
        <label className="ml-auto flex items-center gap-1 text-gray-600">
          <input
            type="checkbox"
            checked={team.active}
            onChange={(e) =>
              updateTeam({ _id: String(team._id), active: e.target.checked })
            }
          />
          {t("aktiv (bekommt Termine)")}
        </label>
      </div>

      <CapabilityEditor
        value={team.capabilities ?? []}
        onSave={(capabilities) =>
          updateTeam({ _id: String(team._id), capabilities })
        }
      />

      <div className="mt-3">
        <p className="mb-1 text-xs font-medium text-gray-500">
          {t("Mitglieder")}
        </p>
        {members.length === 0 && (
          <p className="text-gray-600">{t("Noch keine Mitglieder.")}</p>
        )}
        <ul className="flex flex-col gap-1">
          {members.map((u) => (
            <li
              key={u._id}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">
                {displayName(u)}{" "}
                <span className="text-gray-600">{u.emailAddress}</span>
              </span>
              <AskFirst
                disabled={updatingUser}
                question={t(`Aus „${team.name}“ entfernen?`)}
                yes={t("Ja, entfernen")}
                onYes={() => updateUser({ id: u._id, montageTeamId: null })}
                className="inline-flex items-center gap-1 text-red-700 hover:underline"
              >
                <UserMinus className="h-4 w-4" /> {t("entfernen")}
              </AskFirst>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3">
        <div className="flex items-center gap-2 rounded-lg border border-gray-400 px-2 focus-within:ring-2 focus-within:ring-cyan-700">
          <Search className="h-4 w-4 text-gray-400" aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t(`Benutzer zu „${team.name}“ hinzufügen`)}
            placeholder={t("Benutzer per Name oder E-Mail hinzufügen…")}
            className="w-full border-none py-2 text-base focus:ring-0"
          />
        </div>
        {searching && (
          <p className="mt-1 text-xs text-gray-600">{t("Suche…")}</p>
        )}
        {search.trim().length >= 2 && !searching && candidates.length === 0 && (
          <p className="mt-1 text-xs text-gray-600">
            {t("Kein Benutzer gefunden.")}
          </p>
        )}
        <ul className="mt-1 flex flex-col gap-1">
          {candidates.map((u) => (
            <li key={u._id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                {displayName(u)}{" "}
                <span className="text-gray-600">{u.emailAddress}</span>
                {u.montageTeamId && (
                  <span className="ml-1 text-xs text-amber-700">
                    {t("(in anderem Team)")}
                  </span>
                )}
              </span>
              <button
                type="button"
                disabled={updatingUser}
                onClick={async () => {
                  await updateUser({
                    id: u._id,
                    montageTeamId: String(team._id),
                  });
                  setSearch("");
                }}
                className="text-cyan-700 hover:underline"
              >
                {t("hinzufügen")}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Which components a team can install — the options of the funnel's
 * capability question(s). Keys no longer in the funnel stay visible so an
 * admin can remove them.
 */
function CapabilityEditor({
  value,
  onSave,
}: {
  value: string[];
  onSave: (capabilities: string[]) => void;
}) {
  const t = useT();
  const { isOn } = useFeatures();
  const ofWebsite = useCapabilityCatalog();
  const catalog = [
    ...ofWebsite.map(({ key, title, group, groupTitle }) => ({
      key,
      title,
      group,
      groupTitle,
    })),
    // What only other „Leistungen“ need.
    ...(isOn("services")
      ? TRADE_OPTIONS.map((option) => ({
          ...option,
          group: TRADE_GROUP,
          groupTitle: TRADE_GROUP_TITLE,
        }))
      : []),
  ];
  const known = new Set(catalog.map((c) => c.key));
  const legacy = value.filter((k) => !known.has(k));

  const toggle = (key: string) =>
    onSave(
      value.includes(key)
        ? value.filter((k) => k !== key)
        : [...value, key].sort()
    );

  // One block per funnel question (Komponenten, Dienstleistungen, …).
  const groups = catalog.reduce<
    { group: string; title: string; options: typeof catalog }[]
  >((acc, c) => {
    const g = acc.find((x) => x.group === c.group);
    if (g) g.options.push(c);
    else acc.push({ group: c.group, title: c.groupTitle, options: [c] });
    return acc;
  }, []);

  const chip = (key: string, text: string, on: boolean) => (
    <button
      key={key}
      type="button"
      onClick={() => toggle(key)}
      aria-pressed={on}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
        on
          ? "border-cyan-700 bg-cyan-700 text-white"
          : "border-synergy-light-grey bg-white text-gray-600 hover:border-synergy-light-blue/50"
      }`}
    >
      {on && <Check className="h-3 w-3" />}
      {t(text)}
    </button>
  );

  return (
    <div className="mt-3 flex flex-col gap-2">
      <p className="text-xs font-medium text-gray-500">
        {t("Fähigkeiten")}{" "}
        {value.length === 0 && (
          <span className="text-amber-700">
            {t("(nichts gewählt – wird nicht automatisch eingeplant)")}
          </span>
        )}
      </p>
      {groups.map((g) => (
        <div key={g.group}>
          <p className="mb-1 text-xs text-gray-600">{t(g.title)}</p>
          <div className="flex flex-wrap gap-1">
            {g.options.map((c) => chip(c.key, c.title, value.includes(c.key)))}
          </div>
        </div>
      ))}
      {legacy.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {legacy.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => toggle(k)}
              title={t("Nicht mehr im Funnel – zum Entfernen klicken")}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-amber-400 px-2.5 py-1 text-xs text-amber-700"
            >
              {t(`${k} (nicht mehr im Funnel)`)} <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Benutzer & Rechte (full admins only)                             */
/* ---------------------------------------------------------------- */

function UsersTab() {
  const t = useT();
  const { me } = useAccess();
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "privileged">("all");
  const [sort, setSort] = useState<"newest" | "name">("newest");
  const [limit, setLimit] = useState(50);
  const searching = search.trim().length >= 2;
  const { data, isFetching, isError } = useGetAdminUsersQuery(
    searching ? { search, sort, limit } : { scope, sort, limit }
  );
  const users = data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 basis-64 flex-1 items-center gap-2 rounded-lg border border-gray-400 bg-white px-2 focus-within:ring-2 focus-within:ring-cyan-700">
          <Search className="h-4 w-4 text-gray-400" aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(50);
            }}
            aria-label={t("Benutzer suchen")}
            placeholder={t("Benutzer suchen (Name oder E-Mail)…")}
            className="w-full border-none py-2 text-base focus:ring-0"
          />
        </div>
        <select
          aria-label={t("Welche Benutzer")}
          value={scope}
          disabled={searching}
          onChange={(e) => {
            setScope(e.target.value as "all" | "privileged");
            setLimit(50);
          }}
          className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm disabled:opacity-50"
        >
          <option value="all">{t("Alle Benutzer")}</option>
          <option value="privileged">{t("Nur mit Rechten oder Team")}</option>
        </select>
        <select
          aria-label={t("Reihenfolge")}
          value={sort}
          onChange={(e) => setSort(e.target.value as "newest" | "name")}
          className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm"
        >
          <option value="newest">{t("Neueste zuerst")}</option>
          <option value="name">{t("Nach Name")}</option>
        </select>
      </div>
      {isFetching && (
        <p className="text-xs text-gray-600">{t("Wird geladen…")}</p>
      )}
      {isError && !isFetching && <LoadFailed />}
      {!isFetching && !isError && users.length === 0 && (
        <p className="text-gray-500">{t("Keine Benutzer gefunden.")}</p>
      )}
      {users.map((u) => (
        <UserRightsRow key={u._id} user={u} isSelf={u._id === me?.dbUserId} />
      ))}
      {data?.hasMore && (
        <button
          type="button"
          disabled={isFetching}
          onClick={() => setLimit((l) => l + 50)}
          className="self-center rounded-lg border border-synergy-light-grey px-3 py-2 hover:bg-synergy-light-grey disabled:opacity-50"
        >
          {t("Mehr anzeigen")}
        </button>
      )}
    </div>
  );
}

function UserRightsRow({ user, isSelf }: { user: AdminUser; isSelf: boolean }) {
  const t = useT();
  return (
    <div className="rounded-xl border border-synergy-light-grey bg-white p-3">
      <p className="font-medium">
        {displayName(user)}
        {isSelf && (
          <span className="ml-1 text-cyan-700">{t("(Sie)")}</span>
        )}{" "}
        <span className="font-normal text-gray-600">{user.emailAddress}</span>
        {user.createdAt && (
          <span className="ml-2 text-xs font-normal text-gray-600">
            {t(`seit ${new Date(user.createdAt).toLocaleDateString("de-AT")}`)}
          </span>
        )}
      </p>
      <UserRights user={user} isSelf={isSelf} />
    </div>
  );
}

/* ---------------------------------------------------------------- */

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`-mb-px min-h-[44px] border-b-2 px-3 py-2 text-sm font-medium ${
        active
          ? "border-synergy-light-blue text-cyan-700"
          : "border-transparent text-gray-500 hover:text-gray-700"
      }`}
    >
      {children}
    </button>
  );
}

const LoadFailed = () => {
  const t = useT();
  return (
    <p role="alert" className="text-sm text-red-700">
      {t("Das konnte nicht geladen werden. Bitte laden Sie die Seite neu.")}
    </p>
  );
};

function displayName(u: AdminUser) {
  return [u.firstName, u.lastName].filter(Boolean).join(" ") || u.emailAddress;
}

export default MontageVerwaltung;

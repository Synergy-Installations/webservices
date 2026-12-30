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
import {
  CapabilityChips,
  useCapabilityCatalog,
  useCapabilityLabel,
} from "../../shared/montage/TeamAssignmentList";

type Tab = "antraege" | "teams" | "benutzer";

const RIGHT_LABELS: Record<string, string> = {
  "all:*": "Administrator (alles)",
  "montage:*": "Montagekalender verwalten",
  "all:submits": "Alle Anfragen lesen",
  "all:status": "Anfrage-Status ändern",
  "submit:*": "Projekte anlegen",
};

/**
 * /dashboard/montagekalender/verwaltung — admin area for Montageteams:
 * approve / reject applications, manage teams + members, and (full admins
 * only) manage dashboard rights stored in MongoDB.
 */
export const MontageVerwaltung = () => {
  const { isLoading, isAdmin, isMontageAdmin } = useAccess();
  const [tab, setTab] = useState<Tab>("antraege");
  const { data: pendingRes } = useGetApplicationsQuery(
    { status: "pending" },
    { skip: !isMontageAdmin }
  );
  const pendingCount = pendingRes?.data?.length ?? 0;

  if (isLoading) {
    return <p className="mt-16 p-4 text-sm text-gray-400">Wird geladen…</p>;
  }
  if (!isMontageAdmin) {
    return (
      <p className="mt-16 p-4 text-sm text-gray-600">
        Dieser Bereich ist nur für Administratoren.
      </p>
    );
  }

  return (
    <div className="mx-auto mt-12 flex max-w-5xl flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Teams &amp; Anträge</h1>
        <Link
          href="/dashboard/montagekalender"
          className="inline-flex items-center gap-1 text-sm text-synergy-light-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Zum Montagekalender
        </Link>
      </div>

      <div className="flex gap-1 border-b border-synergy-light-grey">
        <TabButton
          active={tab === "antraege"}
          onClick={() => setTab("antraege")}
        >
          Anträge
          {pendingCount > 0 && (
            <span className="ml-1 rounded-full bg-red-500 px-1.5 text-xs text-white">
              {pendingCount}
            </span>
          )}
        </TabButton>
        <TabButton active={tab === "teams"} onClick={() => setTab("teams")}>
          Teams
        </TabButton>
        {isAdmin && (
          <TabButton
            active={tab === "benutzer"}
            onClick={() => setTab("benutzer")}
          >
            Benutzer &amp; Rechte
          </TabButton>
        )}
      </div>

      {tab === "antraege" && <ApplicationsTab />}
      {tab === "teams" && <TeamsTab />}
      {tab === "benutzer" && isAdmin && <UsersTab />}
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Anträge                                                          */
/* ---------------------------------------------------------------- */

function ApplicationsTab() {
  const [showAll, setShowAll] = useState(false);
  const { data, isFetching } = useGetApplicationsQuery(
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
        Auch bearbeitete Anträge anzeigen
      </label>
      {isFetching && <p className="text-xs text-gray-400">Wird geladen…</p>}
      {!isFetching && applications.length === 0 && (
        <p className="text-sm text-gray-500">Keine offenen Anträge.</p>
      )}
      {applications.map((a) => (
        <ApplicationCard key={a._id} application={a} />
      ))}
    </div>
  );
}

function ApplicationCard({ application: a }: { application: TeamApplication }) {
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
        <div>
          <p className="font-semibold">{a.companyName}</p>
          <p className="text-sm text-gray-600">
            {a.contactName} · {a.email} · {a.phone}
            {a.memberCount ? ` · ${a.memberCount} Monteure` : ""}
          </p>
          <p className="text-xs text-gray-400">
            eingereicht am {new Date(a.createdAt).toLocaleDateString("de-AT")}
          </p>
          {a.note && <p className="mt-1 text-sm italic">„{a.note}“</p>}
          <div className="mt-2">
            <span className="mb-1 block text-xs text-gray-500">
              Fähigkeiten:
            </span>
            <CapabilityChips
              labels={(a.capabilities ?? []).map(capLabel)}
              empty="keine Angabe"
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
              Neues Team anlegen
            </label>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                checked={mode === "existing"}
                disabled={teams.length === 0}
                onChange={() => setMode("existing")}
              />
              Bestehendem Team zuordnen
            </label>
          </div>
          {mode === "new" ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Team-Name"
                className="rounded-lg border border-synergy-light-grey px-3 py-2"
              />
              <input
                type="color"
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
                sofort für Kundenbuchungen freigeben
              </label>
              {!activate && (
                <span className="w-full text-xs text-gray-400">
                  Das Team sieht den Kalender sofort und kann Abwesenheiten
                  eintragen. Unter „Teams“ auf „aktiv“ stellen, sobald es
                  Termine bekommen soll.
                </span>
              )}
            </div>
          ) : (
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="rounded-lg border border-synergy-light-grey px-3 py-2"
            >
              <option value="">Team auswählen…</option>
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
              className="inline-flex items-center gap-1 rounded-lg bg-synergy-light-blue px-3 py-2 font-medium text-white disabled:opacity-50"
            >
              <Check className="h-4 w-4" /> Freigeben
            </button>
            <input
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Begründung (optional, sieht der Antragsteller)"
              className="min-w-[16rem] flex-1 rounded-lg border border-synergy-light-grey px-3 py-2"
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
              className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-2 font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              <X className="h-4 w-4" /> Ablehnen
            </button>
          </div>
          {error && <p className="text-red-600">{error}</p>}
        </div>
      )}
      {!pending && a.reviewNote && (
        <p className="mt-2 text-sm text-gray-500">Begründung: {a.reviewNote}</p>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: TeamApplication["status"] }) {
  const map = {
    pending: ["Offen", "bg-amber-100 text-amber-800"],
    approved: ["Freigegeben", "bg-green-100 text-green-800"],
    rejected: ["Abgelehnt", "bg-red-100 text-red-800"],
  } as const;
  const [label, cls] = map[status];
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
      {label}
    </span>
  );
}

/* ---------------------------------------------------------------- */
/* Teams                                                            */
/* ---------------------------------------------------------------- */

function TeamsTab() {
  const { data: teamsRes } = useGetTeamsQuery();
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
      {unmatched.length > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {unmatched.length === 1
            ? "1 aktives Team hat"
            : `${unmatched.length} aktive Teams haben`}{" "}
          noch keine Fähigkeiten hinterlegt und{" "}
          {unmatched.length === 1 ? "wird" : "werden"} nicht automatisch
          eingeplant: {unmatched.map((t: any) => t.name).join(", ")}.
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
        <span className="font-medium text-gray-700">Neues Team:</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Team-Name"
          className="rounded-lg border border-synergy-light-grey px-3 py-2"
        />
        <input
          type="color"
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
          className="rounded-lg bg-synergy-light-blue px-3 py-2 font-medium text-white disabled:opacity-50"
        >
          Team anlegen
        </button>
      </div>
    </div>
  );
}

function TeamCard({ team, members }: { team: any; members: AdminUser[] }) {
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
          defaultValue={team.color}
          onBlur={(e) =>
            e.target.value !== team.color &&
            updateTeam({ _id: String(team._id), color: e.target.value })
          }
          className="h-8 w-10 rounded border border-synergy-light-grey"
        />
        <input
          defaultValue={team.name}
          onBlur={(e) =>
            e.target.value.trim() &&
            e.target.value !== team.name &&
            updateTeam({ _id: String(team._id), name: e.target.value.trim() })
          }
          className="rounded-lg border border-transparent px-2 py-1 font-semibold hover:border-synergy-light-grey"
        />
        <label className="ml-auto flex items-center gap-1 text-gray-600">
          <input
            type="checkbox"
            checked={team.active}
            onChange={(e) =>
              updateTeam({ _id: String(team._id), active: e.target.checked })
            }
          />
          aktiv (bekommt Termine)
        </label>
      </div>

      <CapabilityEditor
        value={team.capabilities ?? []}
        onSave={(capabilities) =>
          updateTeam({ _id: String(team._id), capabilities })
        }
      />

      <div className="mt-3">
        <p className="mb-1 text-xs font-medium text-gray-500">Mitglieder</p>
        {members.length === 0 && (
          <p className="text-gray-400">Noch keine Mitglieder.</p>
        )}
        <ul className="flex flex-col gap-1">
          {members.map((u) => (
            <li key={u._id} className="flex items-center justify-between gap-2">
              <span>
                {displayName(u)}{" "}
                <span className="text-gray-400">{u.emailAddress}</span>
              </span>
              <button
                type="button"
                disabled={updatingUser}
                onClick={() => {
                  if (
                    window.confirm(
                      `${displayName(u)} aus „${team.name}“ entfernen?`
                    )
                  )
                    updateUser({ id: u._id, montageTeamId: null });
                }}
                className="inline-flex items-center gap-1 text-red-600 hover:underline"
              >
                <UserMinus className="h-4 w-4" /> entfernen
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3">
        <div className="flex items-center gap-2 rounded-lg border border-synergy-light-grey px-2">
          <Search className="h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Benutzer per Name oder E-Mail hinzufügen…"
            className="w-full border-none py-2 text-sm focus:ring-0"
          />
        </div>
        {searching && <p className="mt-1 text-xs text-gray-400">Suche…</p>}
        {search.trim().length >= 2 && !searching && candidates.length === 0 && (
          <p className="mt-1 text-xs text-gray-400">Kein Benutzer gefunden.</p>
        )}
        <ul className="mt-1 flex flex-col gap-1">
          {candidates.map((u) => (
            <li key={u._id} className="flex items-center justify-between gap-2">
              <span>
                {displayName(u)}{" "}
                <span className="text-gray-400">{u.emailAddress}</span>
                {u.montageTeamId && (
                  <span className="ml-1 text-xs text-amber-600">
                    (in anderem Team)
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
                className="text-synergy-light-blue hover:underline"
              >
                hinzufügen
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
  const catalog = useCapabilityCatalog();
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
          ? "border-synergy-light-blue bg-synergy-light-blue text-white"
          : "border-synergy-light-grey bg-white text-gray-600 hover:border-synergy-light-blue/50"
      }`}
    >
      {on && <Check className="h-3 w-3" />}
      {text}
    </button>
  );

  return (
    <div className="mt-3 flex flex-col gap-2">
      <p className="text-xs font-medium text-gray-500">
        Fähigkeiten{" "}
        {value.length === 0 && (
          <span className="text-amber-600">
            (nichts gewählt – wird nicht automatisch eingeplant)
          </span>
        )}
      </p>
      {groups.map((g) => (
        <div key={g.group}>
          <p className="mb-1 text-xs text-gray-400">{g.title}</p>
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
              title="Nicht mehr im Funnel – zum Entfernen klicken"
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-amber-400 px-2.5 py-1 text-xs text-amber-700"
            >
              {k} (nicht mehr im Funnel) <X className="h-3 w-3" />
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
  const { me } = useAccess();
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "privileged">("all");
  const [sort, setSort] = useState<"newest" | "name">("newest");
  const [limit, setLimit] = useState(50);
  const searching = search.trim().length >= 2;
  const { data, isFetching } = useGetAdminUsersQuery(
    searching ? { search, sort, limit } : { scope, sort, limit }
  );
  const users = data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[16rem] flex-1 items-center gap-2 rounded-lg border border-synergy-light-grey bg-white px-2">
          <Search className="h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(50);
            }}
            placeholder="Benutzer suchen (Name oder E-Mail)…"
            className="w-full border-none py-2 text-sm focus:ring-0"
          />
        </div>
        <select
          value={scope}
          disabled={searching}
          onChange={(e) => {
            setScope(e.target.value as "all" | "privileged");
            setLimit(50);
          }}
          className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm disabled:opacity-50"
        >
          <option value="all">Alle Benutzer</option>
          <option value="privileged">Nur mit Rechten oder Team</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as "newest" | "name")}
          className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm"
        >
          <option value="newest">Neueste zuerst</option>
          <option value="name">Nach Name</option>
        </select>
      </div>
      {isFetching && <p className="text-xs text-gray-400">Wird geladen…</p>}
      {!isFetching && users.length === 0 && (
        <p className="text-gray-500">Keine Benutzer gefunden.</p>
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
          Mehr anzeigen
        </button>
      )}
    </div>
  );
}

const RIGHT_ERRORS: Record<string, string> = {
  LAST_ADMIN:
    "Mindestens ein Administrator muss bleiben – zuerst jemand anderem Admin-Rechte geben.",
  UNKNOWN_RIGHT: "Dieses Recht ist unbekannt.",
  Forbidden: "Dafür fehlen Ihnen die Rechte.",
};

function UserRightsRow({ user, isSelf }: { user: AdminUser; isSelf: boolean }) {
  const [updateUser, { isLoading }] = useUpdateAdminUserMutation();
  const [error, setError] = useState<string | null>(null);
  const legacyRights = user.accessRights.filter((r) => !(r in RIGHT_LABELS));

  const save = async (next: string[]) => {
    setError(null);
    if (
      isSelf &&
      user.accessRights.includes("all:*") &&
      !next.includes("all:*") &&
      !window.confirm(
        "Sich selbst die Admin-Rechte entziehen? Sie verlieren sofort den Zugriff auf diese Seite."
      )
    )
      return;
    const res: any = await updateUser({ id: user._id, accessRights: next });
    if (res?.error) {
      const code = res.error?.data?.error;
      setError(
        RIGHT_ERRORS[code] ??
          `Speichern fehlgeschlagen (${res.error?.status ?? "?"}${code ? ` · ${code}` : ""}).`
      );
    }
  };

  const toggle = (right: string, on: boolean) =>
    save(
      on
        ? [...user.accessRights, right]
        : user.accessRights.filter((r) => r !== right)
    );

  return (
    <div className="rounded-xl border border-synergy-light-grey bg-white p-3">
      <p className="font-medium">
        {displayName(user)}
        {isSelf && (
          <span className="ml-1 text-synergy-light-blue">(Sie)</span>
        )}{" "}
        <span className="font-normal text-gray-400">{user.emailAddress}</span>
        {user.createdAt && (
          <span className="ml-2 text-xs font-normal text-gray-400">
            seit {new Date(user.createdAt).toLocaleDateString("de-AT")}
          </span>
        )}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {Object.entries(RIGHT_LABELS).map(([right, label]) => (
          <label key={right} className="flex items-center gap-1">
            <input
              type="checkbox"
              disabled={isLoading}
              checked={user.accessRights.includes(right)}
              onChange={(e) => toggle(right, e.target.checked)}
            />
            {label}
          </label>
        ))}
      </div>
      {legacyRights.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-gray-500">
          Weitere Rechte:
          {legacyRights.map((r) => (
            <span
              key={r}
              className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 font-mono"
            >
              {r}
              <button
                type="button"
                disabled={isLoading}
                onClick={() => toggle(r, false)}
                aria-label={`${r} entfernen`}
                className="text-gray-400 hover:text-red-600"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {error && <p className="mt-1 text-red-600">{error}</p>}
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
      onClick={onClick}
      className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
        active
          ? "border-synergy-light-blue text-synergy-light-blue"
          : "border-transparent text-gray-500 hover:text-gray-700"
      }`}
    >
      {children}
    </button>
  );
}

function displayName(u: AdminUser) {
  return [u.firstName, u.lastName].filter(Boolean).join(" ") || u.emailAddress;
}

export default MontageVerwaltung;

"use client";

import { useMemo } from "react";
import { useMessages } from "next-intl";
import {
  capabilityCatalog,
  labelsForCustomer,
  CapabilityOption,
} from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import { tradeTitle } from "@com.synergy/frontend-backend-dashboard/services/capabilities";
import { useT } from "../../dashboard/shared/language/useT";

export interface TeamLike {
  _id: string;
  name?: string;
  color?: string;
}

export interface AssignmentLike {
  teamId: string;
  capabilities: string[];
  labels?: string[];
}

/**
 * The capabilities a Montageteam can declare, read live from the funnel config
 * (forms flagged `montageCapability`). New funnel options appear here without
 * code changes.
 */
export function useCapabilityCatalog(): CapabilityOption[] {
  const messages: any = useMessages();
  return useMemo(
    () =>
      capabilityCatalog(messages?.LandingPage?.ContactUs?.Funnel?.questions),
    [messages]
  );
}

/**
 * key → display label ("Speicher (Dienstleistungen)" where needed), falling
 * back to the option uid for options no longer in the funnel.
 */
export function useCapabilityLabel(): (key: string) => string {
  const t = useT();
  const catalog = useCapabilityCatalog();
  return useMemo(() => {
    const map = new Map(catalog.map((c) => [c.key, c.label]));
    return (key: string) =>
      map.get(key) ?? t(tradeTitle(key)) ?? key.split(":").pop() ?? key;
  }, [catalog, t]);
}

export function CapabilityChips({
  labels,
  highlight = false,
  empty = "–",
}: {
  labels: string[];
  highlight?: boolean;
  empty?: string;
}) {
  if (labels.length === 0) {
    return <span className="text-xs text-gray-400">{empty}</span>;
  }
  return (
    <span className="flex flex-wrap gap-1">
      {labels.map((l) => (
        <span
          key={l}
          className={`rounded-full px-2 py-0.5 text-xs ${
            highlight
              ? "bg-synergy-light-blue text-white"
              : "bg-synergy-light-blue/10 text-cyan-800"
          }`}
        >
          {l}
        </span>
      ))}
    </span>
  );
}

/**
 * "Wer macht was": one row per team with its colour, name and the components
 * it installs. `uncovered` lists required components no assigned team can do.
 */
export function TeamAssignmentList({
  assignments,
  teams,
  uncovered = [],
  highlightTeamId,
  title,
  forCustomer = false,
}: {
  assignments: AssignmentLike[];
  teams: TeamLike[];
  uncovered?: string[];
  highlightTeamId?: string | null;
  /** Null: no title. */
  title?: string | null;
  /** One „Speicher“, whichever question it came from. */
  forCustomer?: boolean;
}) {
  const t = useT();
  const label = useCapabilityLabel();
  const shown = (labels: string[]) =>
    forCustomer ? labelsForCustomer(labels) : labels;
  const teamById = new Map(teams.map((team) => [String(team._id), team]));
  if (assignments.length === 0 && uncovered.length === 0) return null;

  return (
    <div>
      {title !== null && (
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
          {title ?? t("Wer macht was")}
        </p>
      )}
      <ul className="divide-y divide-synergy-light-grey">
        {assignments.map((a) => {
          const team = teamById.get(String(a.teamId));
          const own = highlightTeamId === String(a.teamId);
          const labels = shown(
            a.labels?.length ? a.labels : a.capabilities.map(label)
          );
          return (
            <li
              key={String(a.teamId)}
              className="flex items-start justify-between gap-3 py-2 text-sm"
            >
              <span className="flex shrink-0 items-center gap-2 font-medium">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: team?.color ?? "#0CC0DF" }}
                />
                {team?.name ?? t("Montageteam")}
                {own && (
                  <span className="text-xs font-normal text-synergy-light-blue">
                    {t("(Ihr Team)")}
                  </span>
                )}
              </span>
              <CapabilityChips
                labels={labels}
                highlight={own}
                empty={t("Unterstützung vor Ort")}
              />
            </li>
          );
        })}
      </ul>
      {uncovered.length > 0 && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {t(`Noch kein Team für: ${shown(uncovered.map(label)).join(", ")}`)}
        </p>
      )}
    </div>
  );
}

/**
 * Optional Montageteam choice. "" = automatic matching. Each team shows what it
 * can do (limited to what the job needs, when known).
 */
export function TeamPreferenceSelect({
  teams,
  value,
  onChange,
  requirements = [],
  label,
}: {
  teams: (TeamLike & { capabilities?: string[] })[];
  value: string;
  onChange: (teamId: string) => void;
  requirements?: string[];
  label?: string;
}) {
  const t = useT();
  const capLabel = useCapabilityLabel();
  const selected = teams.find((team) => String(team._id) === value);
  const relevant = (caps: string[] = []) =>
    requirements.length ? caps.filter((c) => requirements.includes(c)) : caps;

  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-gray-600">
        {label ?? t("Montageteam (optional)")}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-synergy-light-grey bg-white px-3 py-2 text-sm"
      >
        <option value="">
          {t("Automatisch – passendes Team wird gewählt")}
        </option>
        {teams.map((team) => (
          <option key={team._id} value={String(team._id)}>
            {team.name} –{" "}
            {labelsForCustomer(relevant(team.capabilities).map(capLabel)).join(
              ", "
            )}
          </option>
        ))}
      </select>
      {selected && (
        <span className="text-xs text-gray-500">
          {t(
            requirements.some((r) => !(selected.capabilities ?? []).includes(r))
              ? "Für die übrigen Komponenten wird automatisch ein weiteres Team eingeplant."
              : "Dieses Team übernimmt alle gewählten Komponenten."
          )}
        </span>
      )}
    </label>
  );
}

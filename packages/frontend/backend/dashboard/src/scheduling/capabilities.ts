/**
 * Montageteam capabilities — "which components / services can a team do" —
 * and the matching of a Submit's requirements onto a minimal set of teams.
 *
 * Pure module (no DB access) so it can run in the browser (funnel picker,
 * application funnel) as well as on the server.
 *
 * Future-proofing: capability questions are *marked in the funnel config*
 * (`"montageCapability": "<group>"` on a form, e.g. "komponenten" or
 * "dienstleistungen"), never hard-coded by title. A team answers exactly the
 * same questions as a customer (1:1). A capability key is
 * `<group>:<option uid>` (`komponenten:speicher`, `dienstleistungen:speicher`)
 * — the group keeps equally named options of different questions apart, the
 * option uid is the stable vocabulary the AI extraction uses as well. New
 * options or newly flagged forms show up automatically in the application
 * funnel, the admin editor and the matching, without code changes.
 */

/**
 * Forms that were capability forms before the `montageCapability` flag
 * existed (uid → group). Submits saved earlier don't carry the flag, so they
 * are recognised by uid instead.
 */
export const LEGACY_CAPABILITY_FORMS: Record<string, string> = {
  "interested-products-komponenten-cards": "komponenten",
  "interested-products-schnittstelle": "dienstleistungen",
};

/** Display name per capability group (falls back to the question title). */
export const CAPABILITY_GROUP_TITLES: Record<string, string> = {
  komponenten: "Komponenten",
  dienstleistungen: "Dienstleistungen",
};

/** Allowed shape of a capability key: `<group>:<option uid>`. */
// Option uids may contain umlauts ("wärmepumpe"), hence Unicode classes.
export const CAPABILITY_KEY_RE = new RegExp(
  "^[a-z0-9][a-z0-9-]{0,39}:[\\p{Ll}\\p{N}][\\p{Ll}\\p{N}_-]{0,79}$",
  "u"
);
export const MAX_CAPABILITIES = 100;

/** Most teams a single job may be split across when matching by capability. */
export const MAX_COVER_TEAMS = 3;

/** Strip the random suffix the funnel appends to keys ("speicher-ab12c"). */
const stripSuffix = (key: string) => key.replace(/-[a-z0-9]{5}$/, "");

const slug = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/**
 * The capability group of a form, or null if it is not a capability form.
 * Works on the raw funnel config (keyed by form uid) and on funnel state /
 * saved Submits (random keys, `uid` field).
 */
export function capabilityGroup(form: any, formKey?: string): string | null {
  if (!form || typeof form !== "object") return null;
  const uid =
    typeof form.uid === "string" && form.uid
      ? form.uid
      : formKey
        ? stripSuffix(formKey)
        : "";
  const flag = form.montageCapability;
  if (typeof flag === "string" && flag && flag !== "false") {
    return flag === "true"
      ? (LEGACY_CAPABILITY_FORMS[uid] ?? (slug(uid) || null))
      : slug(flag) || null;
  }
  if (flag === true) return LEGACY_CAPABILITY_FORMS[uid] ?? (slug(uid) || null);
  return LEGACY_CAPABILITY_FORMS[uid] ?? null;
}

export function isCapabilityForm(form: any, formKey?: string): boolean {
  return capabilityGroup(form, formKey) !== null;
}

/** Stable option uid, whether raw config or funnel state. */
export function optionUid(form: any, optionKey: string): string {
  const option = form?.options?.[optionKey];
  const uid = typeof option?.uid === "string" && option.uid ? option.uid : null;
  return uid ?? (option ? optionKey : stripSuffix(optionKey));
}

export const capabilityKey = (group: string, uid: string) => `${group}:${uid}`;

/** The group part of a capability key ("komponenten:speicher" → "komponenten"). */
export const groupOfKey = (key: string) => key.split(":")[0] ?? "";

const groupTitle = (group: string, question?: any) =>
  CAPABILITY_GROUP_TITLES[group] ??
  (typeof question?.title === "string" && question.title
    ? question.title
    : group);

/**
 * Display labels; equally named options of different groups (e.g. "Speicher"
 * as component and as service) get the group appended.
 */
function disambiguate(
  entries: { key: string; title: string; groupTitle: string }[]
): Record<string, string> {
  const groupsByTitle = new Map<string, Set<string>>();
  for (const e of entries) {
    const set = groupsByTitle.get(e.title) ?? new Set<string>();
    set.add(groupOfKey(e.key));
    groupsByTitle.set(e.title, set);
  }
  const out: Record<string, string> = {};
  for (const e of entries) {
    out[e.key] =
      (groupsByTitle.get(e.title)?.size ?? 0) > 1
        ? `${e.title} (${e.groupTitle})`
        : e.title;
  }
  return out;
}

/**
 * For customers „Speicher (Komponenten)“ and „Speicher (Dienstleistungen)“
 * are one „Speicher“: which question it came from only matters to the office.
 */
export function labelsForCustomer(labels: readonly string[]): string[] {
  const groups = Object.values(CAPABILITY_GROUP_TITLES).join("|");
  const suffix = new RegExp(` \\((${groups})\\)$`);
  return Array.from(new Set(labels.map((label) => label.replace(suffix, ""))));
}

export interface Requirements {
  /** Capability keys the job needs (sorted, unique). */
  keys: string[];
  /** Display title per key, taken from the Submit's own options. */
  labels: Record<string, string>;
}

/**
 * The capability keys a Submit requires: the selected options of every
 * capability form in its funnel data (`submit.data` / live funnel state).
 */
export function extractRequirements(data: unknown): Requirements {
  const entries = new Map<
    string,
    { key: string; title: string; groupTitle: string }
  >();
  for (const question of Object.values((data ?? {}) as Record<string, any>)) {
    const forms = (question?.form ?? {}) as Record<string, any>;
    for (const [formKey, form] of Object.entries(forms)) {
      const group = capabilityGroup(form, formKey);
      if (!group) continue;
      const selected: string[] = Array.isArray(
        form?.selected?.selectedOptionsUid
      )
        ? form.selected.selectedOptionsUid
        : [];
      for (const optionKey of selected) {
        const uid = optionUid(form, optionKey);
        if (!uid) continue;
        const key = capabilityKey(group, uid);
        const title = form?.options?.[optionKey]?.title;
        entries.set(key, {
          key,
          title: typeof title === "string" && title ? title : uid,
          groupTitle: groupTitle(group, question),
        });
      }
    }
  }
  const list = Array.from(entries.values());
  return {
    keys: list.map((e) => e.key).sort(),
    labels: disambiguate(list),
  };
}

export interface CapabilityOption {
  key: string;
  /** Option title as in the funnel. */
  title: string;
  /** Title made unique across groups (use this for chips). */
  label: string;
  group: string;
  groupTitle: string;
  icon?: { name?: string; alt?: string; src?: string } | null;
}

/**
 * All capabilities a team can declare, read from the funnel questions config
 * (`messages.LandingPage.ContactUs.Funnel.questions`), in funnel order.
 */
export function capabilityCatalog(
  questionsConfig: unknown
): CapabilityOption[] {
  const out: Omit<CapabilityOption, "label">[] = [];
  const seen = new Set<string>();
  for (const question of Object.values(
    (questionsConfig ?? {}) as Record<string, any>
  )) {
    const forms = (question?.form ?? {}) as Record<string, any>;
    for (const [formKey, form] of Object.entries(forms)) {
      const group = capabilityGroup(form, formKey);
      if (!group) continue;
      for (const optionKey of Object.keys(form?.options ?? {})) {
        const key = capabilityKey(group, optionUid(form, optionKey));
        if (seen.has(key)) continue;
        seen.add(key);
        const option = form.options[optionKey];
        out.push({
          key,
          title: String(option?.title ?? key),
          group,
          groupTitle: groupTitle(group, question),
          icon: option?.icon ?? null,
        });
      }
    }
  }
  const labels = disambiguate(out);
  return out.map((c) => ({ ...c, label: labels[c.key] }));
}

/**
 * Validate a capability list from a request. Returns the cleaned, de-duplicated
 * list, or throws "INVALID_CAPABILITIES".
 */
export function parseCapabilities(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error("INVALID_CAPABILITIES");
  const list = Array.from(
    new Set(value.map((v) => (typeof v === "string" ? v.trim() : "")))
  );
  if (
    list.length > MAX_CAPABILITIES ||
    list.some((k) => !CAPABILITY_KEY_RE.test(k))
  ) {
    throw new Error("INVALID_CAPABILITIES");
  }
  return list.sort();
}

export interface CapableTeam {
  _id: unknown;
  capabilities?: string[] | null;
}

export interface TeamAssignment {
  teamId: string;
  capabilities: string[];
}

export interface TeamCover {
  teamIds: string[];
  assignments: TeamAssignment[];
  uncovered: string[];
}

const capsOf = (t: CapableTeam): string[] =>
  Array.isArray(t.capabilities) ? t.capabilities : [];

/**
 * Split `requirements` across the given teams (in order): each requirement goes
 * to the preferred team if it can do it, otherwise to the team that covers the
 * most requirements overall (ties: earlier in the list). Requirements no team
 * can do are reported as `uncovered`.
 */
export function assignRequirements(
  requirements: string[],
  teams: CapableTeam[],
  preferredTeamId?: string | null
): { assignments: TeamAssignment[]; uncovered: string[] } {
  const ids = teams.map((t) => String(t._id));
  const coverCount = new Map(
    teams.map((t) => [
      String(t._id),
      requirements.filter((r) => capsOf(t).includes(r)).length,
    ])
  );
  const byTeam = new Map<string, string[]>(ids.map((id) => [id, []]));
  const uncovered: string[] = [];
  for (const req of requirements) {
    const able = teams.filter((t) => capsOf(t).includes(req));
    if (able.length === 0) {
      uncovered.push(req);
      continue;
    }
    const preferred = able.find((t) => String(t._id) === preferredTeamId);
    const chosen =
      preferred ??
      able.reduce((best, t) =>
        (coverCount.get(String(t._id)) ?? 0) >
        (coverCount.get(String(best._id)) ?? 0)
          ? t
          : best
      );
    byTeam.get(String(chosen._id))!.push(req);
  }
  return {
    assignments: ids.map((teamId) => ({
      teamId,
      capabilities: byTeam.get(teamId)!,
    })),
    uncovered,
  };
}

/** All k-combinations of `items`, in lexicographic (= input) order. */
function combinations<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  if (k > items.length) return out;
  const idx = Array.from({ length: k }, (_, i) => i);
  for (;;) {
    out.push(idx.map((i) => items[i]));
    let i = k - 1;
    while (i >= 0 && idx[i] === items.length - k + i) i--;
    if (i < 0) return out;
    idx[i]++;
    for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
  }
}

/**
 * Find the smallest set of teams that together can do every requirement.
 * Teams without any capability are never used. With `preferredTeamId` the
 * cover must include that team. Among covers of equal size the first one in
 * the caller's order wins (callers sort teams tightest-placement-first), and
 * `rank` can override that by scoring each candidate cover (lower = better).
 * Returns null when no cover of at most `maxTeams` teams exists.
 */
export function findTeamCover<T extends CapableTeam>({
  requirements,
  teams,
  preferredTeamId,
  maxTeams = MAX_COVER_TEAMS,
  rank,
}: {
  requirements: string[];
  teams: T[];
  preferredTeamId?: string | null;
  maxTeams?: number;
  rank?: (cover: T[]) => number | string;
}): (TeamCover & { teams: T[] }) | null {
  const capable = teams.filter((t) => capsOf(t).length > 0);
  const preferred = preferredTeamId
    ? capable.find((t) => String(t._id) === preferredTeamId)
    : undefined;
  if (preferredTeamId && !preferred) return null;

  const others = capable.filter((t) => t !== preferred);
  const covers = (set: T[]) =>
    requirements.every((r) => set.some((t) => capsOf(t).includes(r)));

  for (let size = 1; size <= maxTeams; size++) {
    let best: T[] | null = null;
    let bestScore: number | string | null = null;
    const restSize = preferred ? size - 1 : size;
    if (restSize < 0) continue;
    for (const rest of combinations<T>(others, restSize)) {
      const set: T[] = preferred ? [preferred, ...rest] : rest;
      if (set.length === 0 || !covers(set)) continue;
      // A team that contributes nothing would only block its calendar —
      // except the customer's explicitly preferred team.
      const minimal = set.every(
        (t) =>
          t === preferred ||
          requirements.length === 0 ||
          requirements.some((r) => capsOf(t).includes(r))
      );
      if (!minimal) continue;
      if (!rank) {
        best = set;
        break;
      }
      const score = rank(set);
      if (bestScore === null || score < bestScore) {
        best = set;
        bestScore = score;
      }
    }
    if (best) {
      const { assignments, uncovered } = assignRequirements(
        requirements,
        best,
        preferredTeamId
      );
      return {
        teams: best,
        teamIds: best.map((t) => String(t._id)),
        assignments,
        uncovered,
      };
    }
  }
  return null;
}

/**
 * Requirements no capable team can do at all (regardless of availability) —
 * lets the UI explain why no dates are offered.
 */
export function uncoverableRequirements(
  requirements: string[],
  teams: CapableTeam[]
): string[] {
  return requirements.filter((r) => !teams.some((t) => capsOf(t).includes(r)));
}

export interface PublicTeam {
  _id: string;
  name: string;
  color: string;
  capabilities: string[];
}

/**
 * Teams worth offering for a job: those that can do at least one of its
 * requirements (all capable teams when there are none). Only public fields.
 */
export function teamsForRequirements(
  teams: (CapableTeam & { name?: string; color?: string })[],
  requirements: string[]
): PublicTeam[] {
  return teams
    .filter(
      (t) =>
        capsOf(t).length > 0 &&
        (requirements.length === 0 ||
          requirements.some((r) => capsOf(t).includes(r)))
    )
    .map((t) => ({
      _id: String(t._id),
      name: t.name ?? "",
      color: t.color ?? "#0CC0DF",
      capabilities: capsOf(t),
    }));
}

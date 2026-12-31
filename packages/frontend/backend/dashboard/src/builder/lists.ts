/**
 * Lists a company arranges itself: the menu, the tabs of an Anfrage and the
 * tiles of the start page. Names, order and what is shown, for everyone or
 * for one role. Pure, also for the browser. What is in the lists is up to
 * the pages; this only knows their keys.
 */
import { isObject, readText } from "../platform/inputs";
import { asWritten, type Translate } from "../language/translate";
import type { NamedChange } from "../platform/features";
import {
  type Audience,
  audienceName,
  type AudienceKey,
  isAudienceKey,
} from "./audiences";
import { entryName } from "./listNames";

export interface ListSetup {
  /** Keys in the order wanted. What is missing here keeps its place. */
  order: string[];
  /** Own names, by key. */
  names: Record<string, string>;
  hidden: string[];
}

export const LISTS = {
  menu: "Menü",
  tabs: "Reiter im Projekt",
  home: "Startseite",
} as const;
export type ListKey = keyof typeof LISTS;

/** What cannot be taken away, or people would not find back. */
export const ALWAYS_THERE: Record<ListKey, readonly string[]> = {
  menu: ["submits", "settings"],
  tabs: ["overview"],
  home: ["submits"],
};

/** „everyone“ counts for every role without an arrangement of its own. */
export type ListAudience = AudienceKey | "everyone";
export const EVERYONE = "everyone" as const;

export type MenuSetup = Record<
  ListKey,
  Partial<Record<ListAudience, ListSetup>>
>;

export const LIST_LIMITS = { name: 40, entries: 80, roles: 40 } as const;

const KEY = /^[a-zA-Z][a-zA-Z0-9_-]{0,59}$/;

export const emptyList = (): ListSetup => ({
  order: [],
  names: {},
  hidden: [],
});

export const isSameList = (a: ListSetup, b: ListSetup): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const keysIn = (value: unknown): string[] =>
  Array.isArray(value)
    ? Array.from(
        new Set(
          value.filter(
            (key): key is string => typeof key === "string" && KEY.test(key)
          )
        )
      ).slice(0, LIST_LIMITS.entries)
    : [];

/** One arrangement as stored or sent; what does not fit is left out. */
export function readList(value: unknown, list: ListKey): ListSetup {
  const stored = isObject(value) ? value : {};
  const names = isObject(stored.names) ? stored.names : {};
  return {
    order: keysIn(stored.order),
    names: Object.fromEntries(
      Object.entries(names)
        .filter(([key]) => KEY.test(key))
        .map(([key, name]) => [key, readText(name).slice(0, LIST_LIMITS.name)])
        .filter(([, name]) => name)
        .slice(0, LIST_LIMITS.entries)
    ),
    hidden: keysIn(stored.hidden).filter(
      (key) => !ALWAYS_THERE[list].includes(key)
    ),
  };
}

const LIST_KEYS = Object.keys(LISTS) as ListKey[];

export function readMenuSetup(stored: unknown): MenuSetup {
  const value = isObject(stored) ? stored : {};
  return Object.fromEntries(
    LIST_KEYS.map((list) => {
      const roles = isObject(value[list]) ? value[list] : {};
      return [
        list,
        Object.fromEntries(
          Object.entries(roles)
            .filter(([role]) => role === EVERYONE || isAudienceKey(role))
            .slice(0, LIST_LIMITS.roles)
            .map(([role, setup]) => [role, readList(setup, list)])
        ),
      ];
    })
  ) as unknown as MenuSetup;
}

/** Checks what the page sent; names that are too long are said, not cut. */
export function parseMenuSetup(
  body: unknown
): { value: MenuSetup } | { errors: Record<string, string> } {
  if (!isObject(body))
    return { errors: { menu: "Bitte die Eingaben prüfen." } };
  const errors: Record<string, string> = {};
  for (const list of LIST_KEYS) {
    const roles = isObject(body[list]) ? body[list] : {};
    for (const [role, setup] of Object.entries(roles)) {
      if (role !== EVERYONE && !isAudienceKey(role)) {
        errors[list] = "Diese Rolle gibt es nicht.";
      }
      const names = isObject(setup) && isObject(setup.names) ? setup.names : {};
      for (const [key, name] of Object.entries(names)) {
        if (readText(name).length > LIST_LIMITS.name) {
          errors[`${list}.${key}`] =
            `Der Name ist zu lang, höchstens ${LIST_LIMITS.name} Zeichen.`;
        }
      }
    }
  }
  return Object.keys(errors).length
    ? { errors }
    : { value: readMenuSetup(body) };
}

/** The arrangement that counts for a person; null = as in the program. */
export function listFor(
  setup: MenuSetup,
  list: ListKey,
  { own, base }: Audience
): ListSetup | null {
  const roles = setup[list];
  return (
    (own ? roles[own] : undefined) ?? roles[base] ?? roles[EVERYONE] ?? null
  );
}

/**
 * The entries as arranged. What the arrangement does not know yet (a new
 * function) stays behind the entry it follows in the program.
 */
export function sortedEntries<T extends { key: string }>(
  entries: readonly T[],
  order: readonly string[]
): T[] {
  const known = order.flatMap(
    (key) => entries.find((entry) => entry.key === key) ?? []
  );
  const result = [...known];
  entries.forEach((entry, index) => {
    if (known.includes(entry)) return;
    const before = entries
      .slice(0, index)
      .reverse()
      .find((other) => result.includes(other));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, entry);
  });
  return result;
}

/** What a person sees: own names, the order wanted, without what is hidden. */
export function arranged<T extends { key: string; label: string }>(
  entries: readonly T[],
  setup: ListSetup | null | undefined,
  list: ListKey
): T[] {
  if (!setup) return [...entries];
  return sortedEntries(entries, setup.order)
    .filter(
      ({ key }) =>
        !setup.hidden.includes(key) || ALWAYS_THERE[list].includes(key)
    )
    .map((entry) =>
      setup.names[entry.key]
        ? { ...entry, label: setup.names[entry.key] }
        : entry
    );
}

/** For the Änderungsprotokoll: one line for each list and role. */
export function menuChanges(
  before: MenuSetup,
  after: MenuSetup,
  /** Of the company, for their names. */
  ownRoles: readonly { id: string; name: string }[] = [],
  t: Translate = asWritten
): NamedChange[] {
  const describe = (
    list: ListKey,
    setup: ListSetup | undefined
  ): string | null => {
    if (!setup) return null;
    const inWords = (keys: readonly string[]) =>
      keys.map((key) => t(entryName(list, key))).join(", ");
    return [
      setup.order.length ? t(`Reihenfolge: ${inWords(setup.order)}`) : null,
      setup.hidden.length ? t(`Ausgeblendet: ${inWords(setup.hidden)}`) : null,
      ...Object.entries(setup.names).map(([key, name]) =>
        t(`„${entryName(list, key)}“ heißt „${name}“`)
      ),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  return LIST_KEYS.flatMap((list) => {
    const roles = new Set([
      ...Object.keys(before[list]),
      ...Object.keys(after[list]),
    ]) as Set<ListAudience>;
    return Array.from(roles).flatMap((role) => {
      const [old, next] = [before[list][role], after[list][role]].map((setup) =>
        describe(list, setup)
      );
      return old === next
        ? []
        : [
            {
              key:
                role === EVERYONE
                  ? t(`${LISTS[list]} – Alle`)
                  : `${t(LISTS[list])} – ${t(audienceName(role, ownRoles))}`,
              before: old,
              after: next,
            },
          ];
    });
  });
}

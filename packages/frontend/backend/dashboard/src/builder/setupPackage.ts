/**
 * A whole setup as a file, to take it to another company. Pure, for the
 * server and the browser. No people, no keys, no customers, no Firmendaten
 * and no prices are in it: what goes along says exchange.ts.
 */
import {
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
} from "../platform/companyRules";
import type { NamedChange } from "../platform/features";
import { isObject, readText } from "../platform/inputs";

const KIND = "dashboard-setup";
const FORMAT = 1;

export const PACKAGE_LIMITS = {
  name: 80,
  /** Characters of the file. */
  size: 1_000_000,
} as const;

export interface SetupPackage {
  kind: typeof KIND;
  format: typeof FORMAT;
  name: string;
  madeAt: string;
  /** By the key of the part, see builder/history.ts. */
  areas: Record<string, unknown>;
}

export const newPackage = (
  name: string,
  areas: SetupPackage["areas"],
  now: Date = new Date()
): SetupPackage => ({
  kind: KIND,
  format: FORMAT,
  name: name.trim().slice(0, PACKAGE_LIMITS.name) || "Einstellungen",
  madeAt: now.toISOString(),
  areas,
});

/** Null: that is no such file. What is in it is checked when it is used. */
export function readPackage(value: unknown): SetupPackage | null {
  if (!isObject(value) || value.kind !== KIND || value.format !== FORMAT) {
    return null;
  }
  const { areas, madeAt } = value;
  if (!isObject(areas) || typeof madeAt !== "string") return null;
  if (Number.isNaN(Date.parse(madeAt))) return null;
  return newPackage(
    readText(value.name),
    Object.fromEntries(
      Object.entries(areas).filter(([key]) => /^[a-zA-Z]{1,40}$/.test(key))
    ),
    new Date(madeAt)
  );
}

/** What was found in one part of a package. */
export interface PackagePart {
  area: string;
  name: string;
  changes: { key: string; before: unknown; after: unknown }[];
  /** Why it cannot be taken over. */
  problem?: string;
}

// --- Startpaket ----------------------------------------------------------

/** What new companies of each kind begin with; kept by the operator. */
export type StarterSetup = Record<NewCompanyKind, SetupPackage | null>;
const KINDS = Object.keys(NEW_COMPANY_KINDS) as NewCompanyKind[];

export function readStarterSetup(stored: unknown): StarterSetup {
  const value = isObject(stored) ? stored : {};
  return Object.fromEntries(
    KINDS.map((kind) => [kind, readPackage(value[kind])])
  ) as StarterSetup;
}

export function parseStarterSetup(
  body: unknown
): { value: StarterSetup } | { errors: Record<string, string> } {
  const value = readStarterSetup(body);
  const wrong = KINDS.filter(
    (kind) => isObject(body) && body[kind] && !value[kind]
  );
  return wrong.length
    ? {
        errors: Object.fromEntries(
          wrong.map((kind) => [kind, "Das ist keine Datei mit Einstellungen."])
        ),
      }
    : { value };
}

const packageWords = (setup: SetupPackage | null) =>
  setup && `${setup.name} vom ${setup.madeAt.slice(0, 10)}`;

export const starterChanges = (
  before: StarterSetup,
  after: StarterSetup
): NamedChange[] =>
  KINDS.filter(
    (kind) => JSON.stringify(before[kind]) !== JSON.stringify(after[kind])
  ).map((kind) => ({
    key: NEW_COMPANY_KINDS[kind],
    before: packageWords(before[kind]),
    after: packageWords(after[kind]),
  }));

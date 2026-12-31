/**
 * Writes down and reads what „Betrieb“ shows (operations/names.ts). Server
 * only. Nothing here may disturb what it watches: it never throws and gives
 * up after two seconds.
 */
import OperationNote from "../db/models/operationNote";
import { FAILURE_KINDS } from "../closing/failureKinds";
import { listCompanies } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { timeLimit } from "../platform/timeLimit";
import { addDays } from "../scheduling/dates";
import type { OperationEntry, OperationKind } from "./names";

const LIMIT_MS = 2_000;
/** Of the names that come from outside, on one day. */
const MAX_POLICY_NAMES = 100;

/** For the company of the frame. */
export async function noteOperations(
  entries: readonly OperationEntry[]
): Promise<void> {
  if (!entries.length) return;
  try {
    await timeLimit(LIMIT_MS)(async () => {
      if (!(await isFeatureOn("operations"))) return;
      const { dbConnect } = await import("../db/utils/mongodb");
      await dbConnect();
      const companyId = currentCompanyId();
      const now = new Date();
      await Promise.all(
        entries.map((entry) => store(entry, companyId, todayInVienna(now), now))
      );
    });
  } catch (error) {
    console.error("OPERATION_NOT_NOTED", (error as Error | null)?.name);
  }
}

async function store(
  { kind, name, ms = 0 }: OperationEntry,
  companyId: string,
  day: string,
  now: Date
): Promise<void> {
  const _id = `${day}|${companyId}|${kind}|${name}`;
  const isNew = kind === "policy" && !(await OperationNote.exists({ _id }));
  if (
    isNew &&
    (await OperationNote.countDocuments({ day, kind })) >= MAX_POLICY_NAMES
  ) {
    return;
  }
  const add = () =>
    OperationNote.updateOne(
      { _id },
      {
        $inc: { count: 1 },
        $max: { ms },
        $set: { lastAt: now },
        $setOnInsert: { day, companyId, kind, name },
      },
      { upsert: true }
    );
  try {
    await add();
  } catch (error) {
    // Two at the same time: one makes it, the other finds it.
    if ((error as { code?: number } | null)?.code !== 11000) throw error;
    await add();
  }
}

export interface OperationRow {
  name: string;
  count: number;
  /** The longest, for slow ones. */
  ms: number;
  /** ISO */
  lastAt: string;
}
export interface CompanyErrors {
  id: string;
  name: string;
  today: number;
  count: number;
  /** What failed, most often first. */
  rows: OperationRow[];
}
export interface OperationsPage {
  days: number;
  companies: CompanyErrors[];
  slow: OperationRow[];
  policy: OperationRow[];
}

const SHOWN_DAYS = 14;
const SHOWN_ROWS = 20;

type Note = {
  day: string;
  companyId: string;
  kind: OperationKind;
  name: string;
  count: number;
  ms: number;
  lastAt: Date;
};

/** The same name on several days or in several companies: one row. */
function rowsOf(notes: readonly Note[]): OperationRow[] {
  const rows = new Map<string, OperationRow>();
  for (const { kind, name, count, ms, ...note } of notes) {
    const known = rows.get(name);
    const lastAt = note.lastAt.toISOString();
    rows.set(name, {
      name:
        kind === "background" && name in FAILURE_KINDS
          ? FAILURE_KINDS[name as keyof typeof FAILURE_KINDS]
          : name,
      count: count + (known?.count ?? 0),
      ms: Math.max(ms, known?.ms ?? 0),
      lastAt: known && known.lastAt > lastAt ? known.lastAt : lastAt,
    });
  }
  return Array.from(rows.values())
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, SHOWN_ROWS);
}

const isFailure = ({ kind }: Note) => kind === "error" || kind === "background";
const sum = (notes: readonly Note[]) =>
  notes.reduce((total, { count }) => total + count, 0);

/** The last two weeks. Companies with the most errors come first. */
export async function loadOperations(
  now: Date = new Date()
): Promise<OperationsPage> {
  const today = todayInVienna(now);
  const [notes, companies] = await Promise.all([
    OperationNote.find({ day: { $gt: addDays(today, -SHOWN_DAYS) } }).lean<
      Note[]
    >(),
    listCompanies(),
  ]);
  const names = new Map(companies.map(({ id, name }) => [id, name]));
  const failures = notes.filter(isFailure);
  const ids = Array.from(new Set(failures.map(({ companyId }) => companyId)));
  return {
    days: SHOWN_DAYS,
    companies: ids
      .map((id) => {
        const own = failures.filter(({ companyId }) => companyId === id);
        return {
          id,
          name: names.get(id) ?? "Gelöschte Firma",
          today: sum(own.filter(({ day }) => day === today)),
          count: sum(own),
          rows: rowsOf(own),
        };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    slow: rowsOf(notes.filter(({ kind }) => kind === "slow")).sort(
      (a, b) => b.ms - a.ms
    ),
    policy: rowsOf(notes.filter(({ kind }) => kind === "policy")),
  };
}

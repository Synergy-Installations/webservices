/**
 * Saves a part of what a company set up: checks it, writes it if nobody was
 * faster, keeps the version and does what follows from it. Server only. The
 * rights and the switch are up to the route.
 */
import { readFeatures } from "../platform/featureStore";
import { removedFields, typeErrors } from "./customFields";
import { deleteFieldValues } from "./customValueStore";
import {
  type Change,
  findVersion,
  type HistoryArea,
  historyArea,
  isOtherArea,
  keepVersion,
  withHistory,
} from "./history";
import {
  SETUP_PARTS,
  type SetupErrors,
  type SetupPart,
  type SetupValues,
} from "./setupParts";
import { type ChangedPerson, checkRoles, followRoles } from "./rolePeople";
import { withSince } from "./rules";
import { loadSetup, readStoredSetup, writeSetup } from "./setupStore";

export interface SetupActor {
  /** Mongo `User._id`; null for what happens by itself. */
  dbUserId: string | null;
  accessRights: readonly string[];
}

export type SaveAnswer<P extends SetupPart = SetupPart> =
  | {
      saved: {
        value: SetupValues[P];
        version: number;
        changes: Change[];
        /** Whose rights changed along with it. */
        people?: ChangedPerson[];
      };
    }
  | { errors: SetupErrors }
  /** Somebody saved meanwhile. */
  | { conflict: true };

interface Follow<T> {
  /** What the server fills in itself. */
  complete?: (before: T, after: T) => T;
  /** What only the database knows; errors by field. */
  check?: (
    before: T,
    after: T,
    actor: SetupActor
  ) => Promise<SetupErrors | null>;
  /** After it is saved. Answers with the people whose rights changed. */
  after?: (
    before: T,
    after: T,
    actor: SetupActor
  ) => Promise<ChangedPerson[] | void>;
}

const FOLLOWS: { [P in SetupPart]?: Follow<SetupValues[P]> } = {
  customFields: {
    check: async (before, after) => typeErrors(before, after),
    after: async (before, after) =>
      deleteFieldValues(removedFields(before, after).map(({ id }) => id)),
  },
  roles: {
    check: (before, after, actor) =>
      checkRoles(before, after, actor.accessRights),
    after: followRoles,
  },
  automations: { complete: withSince },
};

export async function saveSetup<P extends SetupPart>(
  part: P,
  body: unknown,
  {
    version,
    actor,
    restoredFrom = null,
  }: {
    /** The one the page was opened with. */
    version: number;
    actor: SetupActor;
    restoredFrom?: string | null;
  }
): Promise<SaveAnswer<P>> {
  const definition = SETUP_PARTS[part];
  const parsed = definition.parse(body);
  if ("errors" in parsed) return parsed;
  const stored = await readStoredSetup(part);
  if (stored.version !== version) return { conflict: true };

  const follow = FOLLOWS[part] as Follow<SetupValues[P]> | undefined;
  const next = follow?.complete?.(stored.value, parsed.value) ?? parsed.value;
  const errors = await follow?.check?.(stored.value, next, actor);
  if (errors) return { errors };

  const { roles } = await loadSetup("roles");
  const changes = definition.changes(stored.value, next, roles);
  if (JSON.stringify(stored.value) === JSON.stringify(next)) {
    return { saved: { ...stored, changes: [] } };
  }
  if (!(await writeSetup(part, next, version))) {
    return { conflict: true };
  }
  await keepVersion({
    area: part,
    before: stored.value,
    after: next,
    changes,
    by: actor.dbUserId,
    restoredFrom,
  });
  const people = await follow?.after?.(stored.value, next, actor);
  return {
    saved: {
      value: next,
      version: version + 1,
      changes,
      ...(people?.length ? { people } : {}),
    },
  };
}

/** What was written, or why not. */
export type Replaced =
  | { changes: Change[]; people?: ChangedPerson[] }
  | { errors: SetupErrors };

/** Writes a whole part, whatever is there now: going back, or a package. */
export async function replaceArea(
  area: HistoryArea,
  value: unknown,
  actor: SetupActor,
  restoredFrom: string | null = null
): Promise<Replaced> {
  if (isOtherArea(area)) {
    const changes = await withHistory(
      area,
      actor.dbUserId,
      () => historyArea(area).write(value),
      restoredFrom
    );
    return { changes: [...changes] };
  }
  // Two tries: somebody may save in between.
  for (let attempt = 0; ; attempt++) {
    const { version } = await readStoredSetup(area);
    const answer = await saveSetup(
      area,
      // Through the tolerant reader first: an old version may hold something
      // that is not allowed any more.
      SETUP_PARTS[area].read(value),
      { version, actor, restoredFrom }
    );
    if ("saved" in answer) {
      const { changes, people } = answer.saved;
      return { changes, people };
    }
    if ("errors" in answer) return answer;
    if (attempt === 1) {
      return { errors: { [area]: "Gerade speichert jemand anderer." } };
    }
  }
}

/** „Diese Fassung wiederherstellen“. Null: there is no such version. */
export async function restoreVersion(
  id: string,
  actor: SetupActor
): Promise<({ area: HistoryArea } & Replaced) | null> {
  const version = await findVersion(id);
  if (!version) return null;
  const { area, value } = version;
  return { area, ...(await replaceArea(area, value, actor, id)) };
}

/** May this part be changed here right now? */
export async function isAreaOpen(area: HistoryArea): Promise<boolean> {
  if (isOtherArea(area)) return true;
  const { feature } = SETUP_PARTS[area];
  return !feature || (await readFeatures())[feature].active;
}

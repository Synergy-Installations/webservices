/**
 * Retention for the files the AI reads in the funnel
 * (`funnel-uploads/<session>/<stamp>-<name>`, see `buildUploadPath`).
 *
 * They go 30 days after the upload at the latest, except for those whose
 * visitors were told that they stay with their Anfrage (uploadNotice.ts); the
 * caller has the list of these from the database. Documents in the dashboard
 * (`user-upload/…`) are kept as long as the project needs them and are never
 * touched here.
 *
 * Other companies than the operator have their own folder below it
 * (companyFolder.ts) and their own run.
 *
 * Runs as the Trigger.dev task `funnel-upload-cleanup`. Logs carry counts and
 * random session ids only — file names can contain customer names.
 */

export const FUNNEL_UPLOAD_PREFIX = "funnel-uploads/";
export const MAX_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type CleanupMode = "off" | "dry-run" | "on";

/** FUNNEL_UPLOAD_CLEANUP: "on" deletes, "dry-run" only counts, else off. */
export function parseCleanupMode(value: string | undefined): CleanupMode {
  const mode = value?.trim().toLowerCase();
  if (mode === "on" || mode === "true" || mode === "1") return "on";
  if (mode === "dry-run" || mode === "dryrun") return "dry-run";
  return "off";
}

/** FUNNEL_UPLOAD_RETENTION_DAYS: 1–30, default (and maximum) 30. */
export function retentionDays(value: string | undefined): number {
  const days = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(days) || days < 1) return MAX_RETENTION_DAYS;
  return Math.min(days, MAX_RETENTION_DAYS);
}

/** One entry of a Bunny Storage directory listing (fields we use). */
export interface StorageEntry {
  ObjectName: string;
  IsDirectory: boolean;
  DateCreated?: string;
  LastChanged?: string;
}

/** Bunny lists UTC times without a zone, e.g. "2026-12-01T10:00:00.000". */
export function parseStorageDate(value: string | undefined): Date | null {
  if (!value) return null;
  const withZone = /(z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`;
  const date = new Date(withZone);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The later of creation and last change; null if neither is readable. */
export function lastTouched(entry: StorageEntry): Date | null {
  const dates = [entry.DateCreated, entry.LastChanged]
    .map(parseStorageDate)
    .filter((date): date is Date => date !== null);
  if (!dates.length) return null;
  return new Date(Math.max(...dates.map((date) => date.getTime())));
}

/** A plain name inside a folder: no slashes, no dot segments. */
export function isSafeName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    name !== "." &&
    name !== ".." &&
    !/[/\\]/.test(name)
  );
}

export type CleanupAction =
  | { kind: "directory"; path: string }
  | { kind: "file"; path: string };

/**
 * What to delete in one session folder: the whole folder if every file in
 * it is older than the cutoff (and it has no subfolders), else only the
 * expired files. Entries without a readable date are kept, and the files in
 * `keep`; `promised` counts how many of these would be gone otherwise.
 */
export function planSessionCleanup(
  sessionPath: string,
  folder: StorageEntry,
  entries: StorageEntry[],
  cutoff: Date,
  keep: ReadonlySet<string> = new Set()
): { actions: CleanupAction[]; undated: number; promised: number } {
  const expired: string[] = [];
  let kept = 0;
  let undated = 0;
  let promised = 0;
  let subfolders = 0;
  for (const entry of entries) {
    if (!isSafeName(entry.ObjectName)) {
      kept++;
      continue;
    }
    if (entry.IsDirectory) {
      subfolders++;
      continue;
    }
    const touched = lastTouched(entry);
    if (!touched) {
      undated++;
      kept++;
    } else if (touched >= cutoff) {
      kept++;
    } else if (keep.has(`${sessionPath}${entry.ObjectName}`)) {
      promised++;
      kept++;
    } else {
      expired.push(`${sessionPath}${entry.ObjectName}`);
    }
  }

  if (kept === 0 && subfolders === 0) {
    const folderTouched = lastTouched(folder);
    // An empty folder only goes once the folder itself is old enough.
    if (expired.length > 0 || (folderTouched && folderTouched < cutoff)) {
      return {
        actions: [{ kind: "directory", path: sessionPath }],
        undated,
        promised,
      };
    }
  }
  return {
    actions: expired.map((path) => ({ kind: "file", path })),
    undated,
    promised,
  };
}

/** The storage operations the cleanup needs (Bunny in production). */
export interface FileStorage {
  list(path: string): Promise<StorageEntry[]>;
  remove(path: string): Promise<void>;
}

/** Same host rule as the upload Edge Script ("" or "de" = Falkenstein). */
export function storageHostname(region: string): string {
  const value = region
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (!value || value === "de") return "storage.bunnycdn.com";
  if (value.endsWith("storage.bunnycdn.com")) return value;
  return `${value}.storage.bunnycdn.com`;
}

/**
 * Bunny Storage client from BUNNY_STORAGE_ZONE, BUNNY_STORAGE_REGION and
 * BUNNY_STORAGE_ACCESS_KEY (the storage zone password — only in the
 * Trigger.dev environment, never in the browser build).
 */
export function bunnyStorageFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch
): FileStorage {
  const zone = env.BUNNY_STORAGE_ZONE?.trim();
  const accessKey = env.BUNNY_STORAGE_ACCESS_KEY?.trim();
  if (!zone || !accessKey) {
    throw new Error(
      "BUNNY_STORAGE_ZONE and BUNNY_STORAGE_ACCESS_KEY must be set for the funnel upload cleanup."
    );
  }
  const base = `https://${storageHostname(env.BUNNY_STORAGE_REGION ?? "")}/${encodeURIComponent(zone)}/`;
  const url = (path: string) =>
    base + path.split("/").map(encodeURIComponent).join("/");

  return {
    async list(path) {
      const res = await fetchImpl(url(path), {
        headers: { AccessKey: accessKey, Accept: "application/json" },
      });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`Bunny list failed (${res.status})`);
      const data: unknown = await res.json();
      return Array.isArray(data) ? (data as StorageEntry[]) : [];
    },
    async remove(path) {
      const res = await fetchImpl(url(path), {
        method: "DELETE",
        headers: { AccessKey: accessKey },
      });
      if (!res.ok && res.status !== 404) {
        throw new Error(`Bunny delete failed (${res.status})`);
      }
    },
  };
}

export interface CleanupResult {
  mode: Exclude<CleanupMode, "off">;
  cutoff: string;
  sessionsChecked: number;
  directories: number;
  files: number;
  undated: number;
  /** Old enough, but they stay with their Anfrage. */
  kept: number;
  skippedUnsafe: number;
  failed: number;
  /** Stopped at maxActions; the rest follows on the next run. */
  truncated: boolean;
}

/**
 * Deletes (or, in dry-run, counts) everything under `funnel-uploads/` that is
 * older than `days` and not in `keep`. Folders created after the cutoff are not even listed:
 * files cannot be older than their folder.
 */
export async function cleanupFunnelUploads(opts: {
  storage: FileStorage;
  /** `companyRoot("funnel-uploads", …)`; without: the operator's. */
  prefix?: string;
  mode: Exclude<CleanupMode, "off">;
  now: Date;
  days: number;
  /** Paths as in the storage, from `keptUploads` (uploadNoticeStore.ts). */
  keep: ReadonlySet<string>;
  maxActions?: number;
  log?: (message: string, data: Record<string, unknown>) => void;
}): Promise<CleanupResult> {
  const { storage, mode, now, days, keep, maxActions = 2000, log } = opts;
  const prefix = opts.prefix ?? FUNNEL_UPLOAD_PREFIX;
  const cutoff = new Date(now.getTime() - days * DAY_MS);
  const result: CleanupResult = {
    mode,
    cutoff: cutoff.toISOString(),
    sessionsChecked: 0,
    directories: 0,
    files: 0,
    undated: 0,
    kept: 0,
    skippedUnsafe: 0,
    failed: 0,
    truncated: false,
  };

  const run = async (action: CleanupAction, session: string) => {
    if (result.directories + result.files + result.failed >= maxActions) {
      result.truncated = true;
      return;
    }
    try {
      if (mode === "on") await storage.remove(action.path);
      if (action.kind === "directory") result.directories++;
      else result.files++;
    } catch {
      result.failed++;
      log?.("delete failed", { session, kind: action.kind });
    }
  };

  for (const entry of await storage.list(prefix)) {
    if (result.truncated) break;
    if (!isSafeName(entry.ObjectName)) {
      result.skippedUnsafe++;
      continue;
    }

    if (!entry.IsDirectory) {
      // A stray file directly in funnel-uploads/.
      const touched = lastTouched(entry);
      if (!touched) result.undated++;
      else if (touched < cutoff) {
        await run(
          { kind: "file", path: `${prefix}${entry.ObjectName}` },
          "(root)"
        );
      }
      continue;
    }

    const created = parseStorageDate(entry.DateCreated);
    if (created && created >= cutoff) continue;

    result.sessionsChecked++;
    const sessionPath = `${prefix}${entry.ObjectName}/`;
    const { actions, undated, promised } = planSessionCleanup(
      sessionPath,
      entry,
      await storage.list(sessionPath),
      cutoff,
      keep
    );
    result.undated += undated;
    result.kept += promised;
    for (const action of actions) await run(action, entry.ObjectName);
    if (actions.length) {
      log?.(mode === "on" ? "deleted" : "would delete", {
        session: entry.ObjectName,
        items: actions.length,
        wholeFolder: actions[0].kind === "directory",
      });
    }
  }
  return result;
}

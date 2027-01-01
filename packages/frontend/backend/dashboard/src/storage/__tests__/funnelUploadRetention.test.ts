import { describe, it, expect } from "vitest";
import {
  bunnyStorageFromEnv,
  cleanupFunnelUploads,
  FileStorage,
  parseCleanupMode,
  parseStorageDate,
  planSessionCleanup,
  retentionDays,
  StorageEntry,
  storageHostname,
} from "../funnelUploadRetention";

const NOW = new Date("2026-12-08T12:00:00Z");
const NONE: ReadonlySet<string> = new Set();
const CUTOFF = new Date("2026-11-08T12:00:00Z"); // 30 days before NOW

const dir = (name: string, created: string): StorageEntry => ({
  ObjectName: name,
  IsDirectory: true,
  DateCreated: created,
  LastChanged: created,
});
const file = (name: string, created: string): StorageEntry => ({
  ObjectName: name,
  IsDirectory: false,
  DateCreated: created,
  LastChanged: created,
});

const OLD = "2026-10-01T08:00:00.000";
const NEW = "2026-12-01T08:00:00.000";

function fakeStorage(tree: Record<string, StorageEntry[]>) {
  const removed: string[] = [];
  const listed: string[] = [];
  const storage: FileStorage = {
    async list(path) {
      listed.push(path);
      return tree[path] ?? [];
    },
    async remove(path) {
      removed.push(path);
    },
  };
  return { storage, removed, listed };
}

describe("settings", () => {
  it("is off unless explicitly switched on or to dry-run", () => {
    expect(parseCleanupMode(undefined)).toBe("off");
    expect(parseCleanupMode("yes please")).toBe("off");
    expect(parseCleanupMode(" ON ")).toBe("on");
    expect(parseCleanupMode("dry-run")).toBe("dry-run");
  });

  it("keeps at most 30 days", () => {
    expect(retentionDays(undefined)).toBe(30);
    expect(retentionDays("7")).toBe(7);
    expect(retentionDays("90")).toBe(30);
    expect(retentionDays("0")).toBe(30);
  });

  it("reads Bunny's zone-less dates as UTC", () => {
    expect(parseStorageDate("2026-12-01T10:00:00.000")?.toISOString()).toBe(
      "2026-12-01T10:00:00.000Z"
    );
    expect(parseStorageDate("garbage")).toBeNull();
    expect(parseStorageDate(undefined)).toBeNull();
  });
});

describe("planSessionCleanup", () => {
  const folder = dir("s1", OLD);

  it("deletes the whole folder when every file is expired", () => {
    const plan = planSessionCleanup(
      "funnel-uploads/s1/",
      folder,
      [file("a.pdf", OLD), file("b.jpg", OLD)],
      CUTOFF
    );
    expect(plan.actions).toEqual([
      { kind: "directory", path: "funnel-uploads/s1/" },
    ]);
  });

  it("only the expired files when newer ones remain", () => {
    const plan = planSessionCleanup(
      "funnel-uploads/s1/",
      folder,
      [file("a.pdf", OLD), file("b.jpg", NEW)],
      CUTOFF
    );
    expect(plan.actions).toEqual([
      { kind: "file", path: "funnel-uploads/s1/a.pdf" },
    ]);
  });

  it("keeps undated files, subfolders and odd names (and their folder)", () => {
    const plan = planSessionCleanup(
      "funnel-uploads/s1/",
      folder,
      [
        file("a.pdf", OLD),
        { ObjectName: "c.pdf", IsDirectory: false },
        dir("nested", OLD),
        file("../x", OLD),
      ],
      CUTOFF
    );
    expect(plan.actions).toEqual([
      { kind: "file", path: "funnel-uploads/s1/a.pdf" },
    ]);
    expect(plan.undated).toBe(1);
  });

  it("an empty folder goes only once it is old enough", () => {
    expect(
      planSessionCleanup("funnel-uploads/s1/", folder, [], CUTOFF).actions
    ).toHaveLength(1);
    expect(
      planSessionCleanup("funnel-uploads/s2/", dir("s2", NEW), [], CUTOFF)
        .actions
    ).toEqual([]);
  });
});

describe("cleanupFunnelUploads", () => {
  const tree = {
    "funnel-uploads/": [
      dir("old", OLD),
      dir("mixed", OLD),
      dir("fresh", NEW),
      file("stray.pdf", OLD),
      dir("..", OLD),
    ],
    "funnel-uploads/old/": [file("a.pdf", OLD)],
    "funnel-uploads/mixed/": [file("a.pdf", OLD), file("b.pdf", NEW)],
  };

  it("dry-run counts but deletes nothing", async () => {
    const { storage, removed } = fakeStorage(tree);
    const result = await cleanupFunnelUploads({
      storage,
      mode: "dry-run",
      now: NOW,
      days: 30,
      keep: NONE,
    });
    expect(removed).toEqual([]);
    expect(result).toMatchObject({
      directories: 1,
      files: 2,
      skippedUnsafe: 1,
      truncated: false,
    });
  });

  it("on: deletes expired uploads and never lists fresh folders", async () => {
    const { storage, removed, listed } = fakeStorage(tree);
    await cleanupFunnelUploads({
      storage,
      mode: "on",
      now: NOW,
      days: 30,
      keep: NONE,
    });
    expect(removed.sort()).toEqual([
      "funnel-uploads/mixed/a.pdf",
      "funnel-uploads/old/",
      "funnel-uploads/stray.pdf",
    ]);
    expect(listed).not.toContain("funnel-uploads/fresh/");
    expect(removed.every((path) => path.startsWith("funnel-uploads/"))).toBe(
      true
    );
  });

  it("each company only cleans up its own folder", async () => {
    const old = "2026-01-01T10:00:00.000";
    const folder = (ObjectName: string) => ({
      ObjectName,
      IsDirectory: true,
      DateCreated: old,
    });
    const file = { ObjectName: "a.pdf", IsDirectory: false, DateCreated: old };
    const { storage, removed } = fakeStorage({
      "funnel-uploads/": [folder("session-1"), folder("firma")],
      "funnel-uploads/session-1/": [file],
      "funnel-uploads/firma/": [folder("holz")],
      "funnel-uploads/firma/holz/": [folder("session-2")],
      "funnel-uploads/firma/holz/session-2/": [file],
    });
    const run = {
      storage,
      mode: "on",
      now: NOW,
      days: 30,
      keep: NONE,
    } as const;
    await cleanupFunnelUploads(run);
    expect(removed).toEqual(["funnel-uploads/session-1/"]);
    await cleanupFunnelUploads({
      ...run,
      prefix: "funnel-uploads/firma/holz/",
    });
    expect(removed[1]).toBe("funnel-uploads/firma/holz/session-2/");
  });

  const kept = "funnel-uploads/old/a.pdf";

  it.each(["on", "dry-run"] as const)(
    "%s: leaves what has to stay, and counts it",
    async (mode) => {
      const { storage, removed } = fakeStorage({
        ...tree,
        "funnel-uploads/old/": [file("a.pdf", OLD), file("b.pdf", OLD)],
      });
      const result = await cleanupFunnelUploads({
        storage,
        mode,
        now: NOW,
        days: 30,
        // The fresh one would stay anyway and does not count.
        keep: new Set([kept, "funnel-uploads/mixed/b.pdf"]),
      });
      expect(result).toMatchObject({ kept: 1, directories: 0, files: 3 });
      expect(removed.sort()).toEqual(
        mode === "on"
          ? [
              "funnel-uploads/mixed/a.pdf",
              "funnel-uploads/old/b.pdf",
              "funnel-uploads/stray.pdf",
            ]
          : []
      );
    }
  );

  it("never takes a whole folder in which something has to stay", () => {
    const plan = planSessionCleanup(
      "funnel-uploads/old/",
      dir("old", OLD),
      [file("a.pdf", OLD)],
      CUTOFF,
      new Set([kept])
    );
    expect(plan).toEqual({ actions: [], undated: 0, promised: 1 });
  });

  it("stops at maxActions and counts failures", async () => {
    const { storage } = fakeStorage(tree);
    const failing: FileStorage = {
      list: storage.list,
      remove: async () => {
        throw new Error("boom");
      },
    };
    const result = await cleanupFunnelUploads({
      storage: failing,
      mode: "on",
      now: NOW,
      days: 30,
      keep: NONE,
      maxActions: 2,
    });
    expect(result.failed).toBe(2);
    expect(result.truncated).toBe(true);
  });
});

describe("bunnyStorageFromEnv", () => {
  it("needs zone and key", () => {
    expect(() => bunnyStorageFromEnv({})).toThrow();
  });

  it("uses the storage host of the region and the AccessKey header", async () => {
    expect(storageHostname("")).toBe("storage.bunnycdn.com");
    expect(storageHostname("de")).toBe("storage.bunnycdn.com");
    expect(storageHostname("uk")).toBe("uk.storage.bunnycdn.com");

    const calls: { url: string; init?: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify([]), { status: 200 });
    }) as unknown as typeof fetch;
    const storage = bunnyStorageFromEnv(
      { BUNNY_STORAGE_ZONE: "zone", BUNNY_STORAGE_ACCESS_KEY: "secret" },
      fakeFetch
    );
    await storage.list("funnel-uploads/a b/");
    await storage.remove("funnel-uploads/a b/x.pdf");
    expect(calls[0].url).toBe(
      "https://storage.bunnycdn.com/zone/funnel-uploads/a%20b/"
    );
    expect(calls[1].init?.method).toBe("DELETE");
    expect((calls[1].init?.headers as Record<string, string>).AccessKey).toBe(
      "secret"
    );
  });
});

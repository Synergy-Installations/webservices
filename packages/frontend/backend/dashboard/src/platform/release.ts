/**
 * From draft to sent, for everything that leaves the house: offers,
 * documents, invoices, material requests. Pure; the caller stores the result
 * and logs it (`recordChanges(…, "release", …)`).
 *
 *   Entwurf → freigegeben → (gesendet) → zurückgezogen
 *
 * - Only a person releases and sends. What Claude or the server wrote can
 *   never release itself.
 * - What was released never changes again. A change is a new version
 *   (`nextVersion`), and the old one stays as it was.
 * - With `releaseSecondPerson` nobody releases what they wrote themselves.
 *
 * Store the state with `releaseSchema` (db/utils/platformSchemas.ts) and
 * write content only with `onlyDraft` in the filter, so that two people at
 * once cannot change something that has just been released.
 */

export const RELEASE_STATES = [
  "draft",
  "released",
  "sent",
  "withdrawn",
] as const;
export type ReleaseState = (typeof RELEASE_STATES)[number];

export const RELEASE_STATE_LABELS: Record<ReleaseState, string> = {
  draft: "Entwurf",
  released: "Freigegeben",
  sent: "Gesendet",
  withdrawn: "Zurückgezogen",
};

/** A person with an account, or something that writes on its own. */
export type Author =
  | { kind: "person"; userId: string }
  | { kind: "service"; name: string };

/** Everything Claude drafts is written by this author. */
export const CLAUDE: Author = { kind: "service", name: "Claude" };

/** Mongo id of the user: `personAuthor(ctx)`. */
export const personAuthor = (ctx: { dbUserId: string }): Author => ({
  kind: "person",
  userId: ctx.dbUserId,
});

export interface ReleaseStep {
  by: Author;
  at: Date;
}

export interface Release {
  state: ReleaseState;
  /** 1 for the first version. */
  version: number;
  /** Everyone who wrote this version, in the order they started. */
  writtenBy: Author[];
  released: ReleaseStep | null;
  sent: ReleaseStep | null;
  withdrawn: ReleaseStep | null;
}

export type ReleaseResult = { release: Release } | { error: string };

const isPerson = (
  author: Author
): author is Extract<Author, { kind: "person" }> =>
  author.kind === "person" && !!author.userId;

const sameAuthor = (a: Author, b: Author): boolean =>
  a.kind === "person"
    ? b.kind === "person" && a.userId === b.userId
    : b.kind === "service" && a.name === b.name;

const withWriter = (writers: readonly Author[], by: Author): Author[] =>
  writers.some((writer) => sameAuthor(writer, by))
    ? [...writers]
    : [...writers, by];

export const newDraft = (by: Author): Release => ({
  state: "draft",
  version: 1,
  writtenBy: [by],
  released: null,
  sent: null,
  withdrawn: null,
});

/** Only a draft can be written in. */
export const canEditContent = (release: Pick<Release, "state">): boolean =>
  release.state === "draft";

/** For the filter of an update: `{ _id, ...onlyDraft }`. */
export const onlyDraft = { "release.state": "draft" } as const;

/** Someone changes the content of a draft. */
export function editDraft(release: Release, by: Author): ReleaseResult {
  if (!canEditContent(release)) {
    return {
      error:
        "Das ist schon freigegeben und bleibt so. Für eine Änderung bitte eine neue Fassung anlegen.",
    };
  }
  return {
    release: { ...release, writtenBy: withWriter(release.writtenBy, by) },
  };
}

export function releaseDraft(
  release: Release,
  by: Author,
  /** `releaseSecondPerson` is switched on. */
  needsSecondPerson: boolean,
  now: Date = new Date()
): ReleaseResult {
  if (!isPerson(by)) {
    return { error: "Freigeben kann nur ein Mensch." };
  }
  if (release.state !== "draft") {
    return { error: "Nur ein Entwurf lässt sich freigeben." };
  }
  if (
    needsSecondPerson &&
    release.writtenBy.some((writer) => sameAuthor(writer, by))
  ) {
    return {
      error:
        "Das haben Sie selbst geschrieben. Bitte eine zweite Person freigeben lassen.",
    };
  }
  return {
    release: { ...release, state: "released", released: { by, at: now } },
  };
}

export function markSent(
  release: Release,
  by: Author,
  now: Date = new Date()
): ReleaseResult {
  if (!isPerson(by)) return { error: "Senden kann nur ein Mensch." };
  if (release.state !== "released") {
    return {
      error:
        release.state === "sent"
          ? "Das ist schon gesendet."
          : "Zuerst freigeben, dann senden.",
    };
  }
  return { release: { ...release, state: "sent", sent: { by, at: now } } };
}

/** It no longer counts; it stays readable. */
export function withdraw(
  release: Release,
  by: Author,
  now: Date = new Date()
): ReleaseResult {
  if (!isPerson(by)) return { error: "Zurückziehen kann nur ein Mensch." };
  if (release.state !== "released" && release.state !== "sent") {
    return {
      error:
        release.state === "withdrawn"
          ? "Das ist schon zurückgezogen."
          : "Ein Entwurf muss nicht zurückgezogen werden.",
    };
  }
  return {
    release: { ...release, state: "withdrawn", withdrawn: { by, at: now } },
  };
}

/**
 * The state of the next version, for a copy of the content in a document of
 * its own. Withdraw the old one when the new one is released.
 */
export function nextVersion(release: Release, by: Author): ReleaseResult {
  if (release.state === "draft") {
    return { error: "Der Entwurf lässt sich noch direkt ändern." };
  }
  return { release: { ...newDraft(by), version: release.version + 1 } };
}

/** „Fassung 2“: name of the change in the Änderungsprotokoll. */
export const releaseChange = (before: Release | null, after: Release) => ({
  key: `Fassung ${after.version}`,
  before:
    before && before.version === after.version
      ? RELEASE_STATE_LABELS[before.state]
      : null,
  after: RELEASE_STATE_LABELS[after.state],
});

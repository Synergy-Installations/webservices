/**
 * The collection of conversations for tests, in memory. Knows only the few
 * operators chatStore.ts uses. In a test:
 *
 *   vi.mock("…/db/models/assistantChat", async () => ({
 *     default: (await import("…/assistant/testing/memoryChats")).memoryChats,
 *   }));
 */
type Doc = Record<string, any>;

let docs: Doc[] = [];

const at = (doc: any, path: string): any =>
  path.split(".").reduce((value, name) => value?.[name], doc);

const plain = (value: unknown) =>
  value instanceof Date ? value.getTime() : (value ?? null);

function fits(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, wanted]) => {
    if (key === "$or") return wanted.some((part: Doc) => fits(doc, part));
    const value = at(doc, key);
    if (wanted && typeof wanted === "object" && !(wanted instanceof Date)) {
      const [[operator, operand]] = Object.entries(wanted) as [string, any][];
      switch (operator) {
        case "$ne":
          return plain(value) !== plain(operand);
        case "$lt":
          return value != null && plain(value)! < plain(operand)!;
        case "$elemMatch":
          return (value ?? []).some((entry: Doc) => fits(entry, operand));
        default:
          throw new Error(`memoryChats: ${operator} is not known`);
      }
    }
    return plain(value) === plain(wanted);
  });
}

function change(doc: Doc, filter: Doc, update: Doc): void {
  Object.entries(update.$set ?? {}).forEach(([path, value]) => {
    const names = path.split(".");
    const last = names.pop()!;
    const target = names.reduce((inner, name) => inner[name], doc);
    if (last !== "$") {
      target[last] = value;
      return;
    }
    const [list, condition] = Object.entries(filter).find(
      ([, wanted]) => wanted?.$elemMatch
    )!;
    const index = doc[list].findIndex((entry: Doc) =>
      fits(entry, condition.$elemMatch)
    );
    doc[list][index] = value;
  });
  Object.entries(update.$push ?? {}).forEach(([list, { $each }]: any) => {
    doc[list].push(...$each);
  });
}

const query = (value: unknown) => ({
  lean: async () => structuredClone(value ?? null),
});

export const memoryChats = {
  /** Everything that is stored; empty it before each test. */
  all: () => docs,
  clear: () => {
    docs = [];
  },

  findOne: (filter: Doc) => query(docs.find((doc) => fits(doc, filter))),

  updateOne: async (filter: Doc, update: Doc) => {
    const doc = docs.find((entry) => fits(entry, filter));
    if (doc) change(doc, filter, structuredClone(update));
    return { matchedCount: doc ? 1 : 0, modifiedCount: doc ? 1 : 0 };
  },

  /** Only with upsert, like for the lock; the key is unique. */
  findOneAndUpdate: (filter: Doc, update: Doc) => {
    let doc = docs.find((entry) => fits(entry, filter));
    if (!doc) {
      const { $or: _, ...key } = filter;
      if (docs.some((entry) => fits(entry, key))) {
        return {
          lean: async () => {
            throw Object.assign(new Error("E11000"), { code: 11000 });
          },
        };
      }
      doc = {
        ...key,
        messages: [],
        proposals: [],
        goneFiles: [],
        toldUntil: new Date(0),
        contextTokens: 0,
        run: null,
      };
      docs.push(doc);
    }
    change(doc, filter, structuredClone(update));
    return query(doc);
  },

  deleteOne: async (filter: Doc) => {
    docs = docs.filter((doc) => !fits(doc, filter));
  },
};

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose, { Schema } from "mongoose";
import {
  acrossCompanies,
  ForeignCompanyError,
  NoCompanyError,
  runAsCompany,
} from "../../../platform/companyContext";
import { defineModel } from "../defineModel";

/**
 * The separation of the companies, without a database: the collection only
 * writes down what Mongoose sends.
 */

interface PaperShape {
  title: string;
  tenantId?: string;
  ownerId?: unknown;
}
const PaperSchema = new Schema<PaperShape>({
  title: { type: String, required: true },
  ownerId: { type: Schema.Types.ObjectId, ref: "ShelfForTest" },
});
const Paper = defineModel<PaperShape>("PaperForTest", "company", PaperSchema);
const Shelf = defineModel<{ name: string }>(
  "ShelfForTest",
  "company",
  new Schema<{ name: string }>({ name: String })
);
const Person = defineModel<{ name: string }>(
  "PersonForTest",
  "everyone",
  new Schema<{ name: string }>({ name: String })
);

const ID = "64b7f0c2a1b2c3d4e5f60718";
const OPERATOR = { $in: ["synergie", null] };

const sent: { method: string; args: any[] }[] = [];
const stored: Record<string, any[]> = {};
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

function record(model: mongoose.Model<any>) {
  const name = model.modelName;
  const answers: Record<string, unknown> = {
    findOne: null,
    findOneAndUpdate: null,
    findOneAndReplace: null,
    findOneAndDelete: null,
    countDocuments: 0,
    distinct: [],
    updateOne: { acknowledged: true, matchedCount: 1, modifiedCount: 1 },
    updateMany: { acknowledged: true, matchedCount: 1, modifiedCount: 1 },
    replaceOne: { acknowledged: true, matchedCount: 1, modifiedCount: 1 },
    deleteOne: { acknowledged: true, deletedCount: 1 },
    deleteMany: { acknowledged: true, deletedCount: 1 },
    insertOne: { acknowledged: true },
    insertMany: { acknowledged: true, insertedCount: 1, insertedIds: {} },
    bulkWrite: { acknowledged: true, insertedCount: 1, matchedCount: 0 },
    estimatedDocumentCount: 7,
  };
  const target = model.collection as unknown as Record<string, unknown>;
  for (const [method, answer] of Object.entries(answers)) {
    target[method] = async (...args: any[]) => {
      await tick();
      sent.push({ method, args });
      if (method === "findOne") return stored[name]?.[0] ?? null;
      return answer;
    };
  }
  for (const method of ["find", "aggregate"]) {
    target[method] = (...args: any[]) => {
      sent.push({ method, args });
      const docs = () => stored[name] ?? [];
      return {
        toArray: async () => (await tick(), docs()),
        next: async () => null,
        close: async () => {},
        on: () => {},
      };
    };
  }
}

beforeAll(() => {
  mongoose.set("bufferCommands", false);
  [Paper, Shelf, Person].forEach(record);
});
beforeEach(() => {
  sent.length = 0;
  for (const key of Object.keys(stored)) delete stored[key];
});

const doc = () => ({ title: "Plan" });
const change = () => ({ $set: { title: "Neu" } });

/** Everything that asks with a filter. */
const FILTERED: Record<string, (filter?: any) => PromiseLike<unknown>> = {
  find: (filter = {}) => Paper.find(filter).exec(),
  "find + lean": (filter = {}) => Paper.find(filter).lean(),
  cursor: async (filter = {}) => {
    const cursor = Paper.find(filter).cursor();
    try {
      await cursor.next();
    } finally {
      await cursor.close().catch(() => {});
    }
  },
  findOne: (filter = {}) => Paper.findOne(filter),
  exists: (filter = {}) => Paper.exists(filter),
  countDocuments: (filter = {}) => Paper.countDocuments(filter),
  distinct: (filter = {}) => Paper.distinct("title", filter),
  where: (filter = {}) => Paper.where(filter).findOne(),
  updateOne: (filter = {}) => Paper.updateOne(filter, change()),
  updateMany: (filter = {}) => Paper.updateMany(filter, change()),
  findOneAndUpdate: (filter = {}) => Paper.findOneAndUpdate(filter, change()),
  replaceOne: (filter = {}) => Paper.replaceOne(filter, doc()),
  findOneAndReplace: (filter = {}) => Paper.findOneAndReplace(filter, doc()),
  deleteOne: (filter = {}) => Paper.deleteOne(filter),
  deleteMany: (filter = {}) => Paper.deleteMany(filter),
  findOneAndDelete: (filter = {}) => Paper.findOneAndDelete(filter),
};
/** The same by id. */
const BY_ID: Record<string, () => PromiseLike<unknown>> = {
  findById: () => Paper.findById(ID),
  findByIdAndUpdate: () => Paper.findByIdAndUpdate(ID, change()),
  findByIdAndDelete: () => Paper.findByIdAndDelete(ID),
};
/** Everything that writes in another way. */
const OTHER: Record<string, () => PromiseLike<unknown>> = {
  save: () => new Paper(doc()).save(),
  create: () => Paper.create(doc()),
  insertOne: () => (Paper as any).insertOne(doc()),
  insertMany: () => Paper.insertMany([doc(), doc()]),
  "insertMany + lean": () => Paper.insertMany([doc()], { lean: true }),
  bulkWrite: () => Paper.bulkWrite([{ insertOne: { document: doc() as any } }]),
  bulkSave: () => Paper.bulkSave([new Paper(doc())]),
  aggregate: () => Paper.aggregate([{ $match: { title: "Plan" } }]),
};

describe("every way to the documents", () => {
  it.each(Object.keys(FILTERED))(
    "%s only asks for the company",
    async (way) => {
      await runAsCompany("b", () => FILTERED[way]({ title: "Plan" }));
      expect(sent[0].args[way === "distinct" ? 1 : 0]).toEqual({
        title: "Plan",
        tenantId: "b",
      });
      sent.length = 0;
      // Old documents of the operator have no field.
      await runAsCompany("synergie", () => FILTERED[way]({ title: "Plan" }));
      expect(sent[0].args[way === "distinct" ? 1 : 0]).toEqual({
        title: "Plan",
        tenantId: OPERATOR,
      });
    }
  );

  it.each(Object.keys(BY_ID))("%s only asks for the company", async (way) => {
    await runAsCompany("b", BY_ID[way]);
    expect(sent[0].args[0]).toMatchObject({ tenantId: "b" });
    expect(String(sent[0].args[0]._id)).toBe(ID);
  });

  it.each(Object.keys({ ...FILTERED, ...BY_ID, ...OTHER }))(
    "%s throws without a company and sends nothing",
    async (way) => {
      const run = { ...FILTERED, ...BY_ID, ...OTHER }[way];
      await expect((async () => run())()).rejects.toThrow(NoCompanyError);
      expect(sent).toEqual([]);
    }
  );

  it.each(Object.keys(FILTERED))(
    "%s refuses a filter for another company",
    async (way) => {
      for (const filter of [
        { tenantId: "a" },
        { tenantId: { $ne: "x" } },
        { tenantId: { $exists: true } },
        { $or: [{ title: "Plan" }, { tenantId: "a" }] },
        { $and: [{ $nor: [{ tenantId: "a" }] }] },
      ]) {
        await expect(
          runAsCompany("b", () => FILTERED[way](filter))
        ).rejects.toThrow(ForeignCompanyError);
      }
      expect(sent).toEqual([]);
    }
  );

  it("an $or of the caller cannot get around the company", async () => {
    await runAsCompany("b", () =>
      Paper.find({ $or: [{ title: "Plan" }, { tenantId: "b" }] })
    );
    expect(sent[0].args[0].tenantId).toBe("b");
  });

  it("a query asked twice keeps its filter", async () => {
    await runAsCompany("synergie", async () => {
      const query = Paper.find({ title: "Plan" });
      await query;
      await query.clone();
    });
    expect(sent.map(({ args }) => args[0].tenantId)).toEqual([
      OPERATOR,
      OPERATOR,
    ]);
  });

  it("estimatedDocumentCount is not there", async () => {
    await expect(
      runAsCompany("b", () => Paper.estimatedDocumentCount())
    ).rejects.toThrow(/every company/);
    expect(sent).toEqual([]);
  });

  it("collections for everyone need no company", async () => {
    await Person.find({ name: "Eva" });
    expect(sent[0].args[0]).toEqual({ name: "Eva" });
  });
});

describe("new documents", () => {
  const written = () =>
    sent.flatMap(({ method, args }) =>
      method === "insertMany"
        ? args[0]
        : method === "bulkWrite"
          ? args[0].map((op: any) => op.insertOne.document)
          : [args[0]]
    );

  it.each(Object.keys(OTHER).filter((way) => way !== "aggregate"))(
    "%s sets the company",
    async (way) => {
      await runAsCompany("b", OTHER[way]);
      expect(written().map((entry: any) => entry.tenantId)).toEqual(
        written().map(() => "b")
      );
      expect(written().length).toBeGreaterThan(0);
    }
  );

  it("refuses a document for another company", async () => {
    const foreign = { title: "Plan", tenantId: "a" };
    for (const run of [
      () => new Paper(foreign).save(),
      () => Paper.create({ ...foreign }),
      () => Paper.insertMany([{ ...foreign }]),
      () => Paper.insertMany([{ ...foreign }], { lean: true }),
      () => Paper.bulkWrite([{ insertOne: { document: { ...foreign } } }]),
      () => Paper.replaceOne({ _id: ID }, { ...foreign }),
      () => Paper.findOneAndReplace({ _id: ID }, { ...foreign }),
      () =>
        Paper.bulkWrite([
          { replaceOne: { filter: {}, replacement: { ...foreign } as any } },
        ]),
    ]) {
      await expect(runAsCompany("b", run as any)).rejects.toThrow(
        ForeignCompanyError
      );
    }
    expect(sent).toEqual([]);
  });

  it("an upsert sets the company", async () => {
    await runAsCompany("synergie", async () => {
      await Paper.updateOne({ title: "Plan" }, change(), { upsert: true });
      await Paper.findOneAndUpdate(
        { title: "Plan" },
        { title: "Neu" },
        {
          upsert: true,
        }
      );
      await Paper.bulkWrite([
        { updateOne: { filter: {}, update: change(), upsert: true } },
      ]);
    });
    expect(sent[0].args[1].$setOnInsert).toMatchObject({
      tenantId: "synergie",
    });
    expect(sent[1].args[1].$setOnInsert).toMatchObject({
      tenantId: "synergie",
    });
    expect(sent[2].args[0][0].updateOne.update.$setOnInsert).toMatchObject({
      tenantId: "synergie",
    });
  });

  it("a replaced document keeps its company", async () => {
    await runAsCompany("b", () => Paper.replaceOne({ _id: ID }, doc()));
    expect(sent[0].args[1]).toMatchObject({ title: "Plan", tenantId: "b" });
  });
});

describe("the company of a document never changes", () => {
  it.each([
    [{ $set: { tenantId: "a" } }],
    [{ tenantId: "a" }],
    [{ $unset: { tenantId: "" } }],
    [{ $rename: { tenantId: "old" } }],
    [{ $rename: { title: "tenantId" } }],
    [{ $setOnInsert: { tenantId: "a" } }],
  ])("%j is refused", async (update) => {
    for (const run of [
      () => Paper.updateOne({ _id: ID }, update),
      () => Paper.updateMany({}, update),
      () => Paper.findOneAndUpdate({ _id: ID }, update, { upsert: true }),
      () => Paper.bulkWrite([{ updateMany: { filter: {}, update } as any }]),
    ]) {
      await expect(runAsCompany("b", run as any)).rejects.toThrow(
        ForeignCompanyError
      );
    }
    expect(sent).toEqual([]);
  });

  it("refuses pipelines as an update", async () => {
    await expect(
      runAsCompany("b", () =>
        Paper.updateOne({ _id: ID }, [{ $set: { tenantId: "a" } }])
      )
    ).rejects.toThrow(/pipeline/);
  });

  it("naming the own company in an update changes nothing", async () => {
    await runAsCompany("b", () =>
      Paper.updateOne({ _id: ID }, { $set: { tenantId: "b", title: "Neu" } })
    );
    expect(sent[0].args[1]).toEqual({ $set: { title: "Neu" } });
  });
});

describe("a document that was loaded", () => {
  const load = (fields: object) =>
    Paper.hydrate({ _id: new mongoose.Types.ObjectId(ID), ...fields });

  it("is saved, changed and deleted only in its company", async () => {
    await runAsCompany("b", async () => {
      const paper = load({ title: "Plan", tenantId: "b" });
      paper.title = "Neu";
      await paper.save();
      await paper.updateOne(change());
      await paper.deleteOne();
    });
    expect(sent.map(({ method }) => method)).toEqual([
      "updateOne",
      "updateOne",
      "deleteOne",
    ]);
    for (const { args } of sent) {
      expect(args[0]).toMatchObject({ tenantId: "b" });
    }
  });

  it("of another company cannot be saved", async () => {
    await expect(
      runAsCompany("b", async () => {
        const paper = load({ title: "Plan", tenantId: "a" });
        paper.title = "Neu";
        await paper.save();
      })
    ).rejects.toThrow(ForeignCompanyError);
    expect(sent).toEqual([]);
  });

  it("without the field is one of the operator", async () => {
    await runAsCompany("synergie", async () => {
      const paper = load({ title: "Plan" });
      paper.title = "Neu";
      await paper.save();
    });
    expect(sent[0].args[0]).toMatchObject({ tenantId: OPERATOR });
  });
});

describe("aggregate", () => {
  const pipelineOf = async (pipeline: any[], company = "b") => {
    await runAsCompany(company, () => Paper.aggregate(pipeline));
    return sent[0].args[0];
  };
  const shelves = Shelf.collection.collectionName;

  it("starts with the company", async () => {
    expect(await pipelineOf([{ $sort: { title: 1 } }])).toEqual([
      { $match: { tenantId: "b" } },
      { $sort: { title: 1 } },
    ]);
    sent.length = 0;
    expect((await pipelineOf([], "synergie"))[0]).toEqual({
      $match: { tenantId: OPERATOR },
    });
  });

  it("also in what it joins", async () => {
    const own = { $match: { tenantId: "b" } };
    const lookup = {
      from: shelves,
      localField: "ownerId",
      foreignField: "_id",
      as: "shelf",
    };
    expect(
      await pipelineOf([
        { $lookup: lookup },
        { $unionWith: shelves },
        { $unionWith: { coll: shelves, pipeline: [{ $limit: 1 }] } },
        { $facet: { all: [{ $lookup: lookup }] } },
        {
          $graphLookup: {
            from: shelves,
            startWith: "$ownerId",
            connectFromField: "a",
            connectToField: "b",
            as: "tree",
          },
        },
      ])
    ).toEqual([
      own,
      { $lookup: { ...lookup, pipeline: [own] } },
      { $unionWith: { coll: shelves, pipeline: [own] } },
      { $unionWith: { coll: shelves, pipeline: [own, { $limit: 1 }] } },
      { $facet: { all: [{ $lookup: { ...lookup, pipeline: [own] } }] } },
      {
        $graphLookup: expect.objectContaining({
          restrictSearchWithMatch: { tenantId: "b" },
        }),
      },
    ]);
  });

  it("does not filter what is there for everyone", async () => {
    const people = Person.collection.collectionName;
    const [, stage] = await pipelineOf([
      { $lookup: { from: people, as: "person", pipeline: [] } },
    ]);
    expect(stage.$lookup.pipeline).toEqual([]);
  });

  it.each([
    [[{ $match: { tenantId: "a" } }], ForeignCompanyError],
    [[{ $lookup: { from: "unknown", as: "x" } }], /unknown collection/],
    [[{ $out: "copy" }], /not supported/],
    [[{ $merge: { into: "copy" } }], /not supported/],
    [[{ $geoNear: {} }], /not supported/],
  ])("refuses %j", async (pipeline, error) => {
    await expect(
      runAsCompany("b", () => Paper.aggregate(pipeline as any))
    ).rejects.toThrow(error as any);
    expect(sent).toEqual([]);
  });
});

describe("populate", () => {
  it("only finds documents of the company", async () => {
    stored.PaperForTest = [
      { _id: ID, title: "Plan", tenantId: "b", ownerId: ID },
    ];
    await runAsCompany("b", () => Paper.find({}).populate("ownerId"));
    expect(sent[1].args[0]).toMatchObject({ tenantId: "b" });
    expect(sent[1].args[0]._id).toBeDefined();
  });
});

describe("several at once", () => {
  it("never mix", async () => {
    const seen = await Promise.all(
      Array.from({ length: 60 }, (_, index) => {
        const company = `firma-${index % 7}`;
        return runAsCompany(company, async () => {
          await new Promise((done) => setTimeout(done, (index * 13) % 9));
          const first = Paper.find({ title: `${company}|${index}` });
          await new Promise((done) => setImmediate(done));
          await first;
          await Promise.all([
            Paper.countDocuments({ title: `${company}|${index}` }),
            new Promise((done) => setTimeout(done, index % 5)).then(() =>
              Paper.updateOne({ title: `${company}|${index}` }, change())
            ),
          ]);
          await Paper.create({ title: `${company}|${index}` });
          return company;
        });
      })
    );
    expect(seen).toHaveLength(60);
    expect(sent).toHaveLength(240);
    for (const { args } of sent) {
      expect(args[0].title.split("|")[0]).toBe(args[0].tenantId);
    }
  });

  it("a query starts in the company it was made in", async () => {
    // Without `await` inside: it would otherwise start out here.
    await runAsCompany("b", () => Paper.find({}));
    await runAsCompany("a", () =>
      runAsCompany("b", () => Paper.find({}).lean())
    );
    expect(sent.map(({ args }) => args[0].tenantId)).toEqual(["b", "b"]);
  });

  it("after an error the frame of before counts", async () => {
    await runAsCompany("a", async () => {
      await runAsCompany("b", async () => {
        throw new Error("broken");
      }).catch(() => {});
      await Paper.find({});
    });
    expect(sent[0].args[0].tenantId).toBe("a");
  });
});

describe("across companies", () => {
  it("reads without the filter", async () => {
    await acrossCompanies("ownProjects", () => Paper.find({ title: "Plan" }));
    expect(sent[0].args[0]).toEqual({ title: "Plan" });
  });

  it("changes nothing unless the reason is for that", async () => {
    for (const way of ["updateOne", "deleteMany", "findOneAndReplace"]) {
      await expect(
        acrossCompanies("ownProjects", () => FILTERED[way]({}))
      ).rejects.toThrow(ForeignCompanyError);
    }
    await expect(
      acrossCompanies("ownProjects", () => Paper.create(doc()))
    ).rejects.toThrow(ForeignCompanyError);
    expect(sent).toEqual([]);
    await acrossCompanies("accountLink", () => FILTERED.updateMany({}));
    expect(sent[0].args[0]).toEqual({});
  });

  it("a new document has to name its company", async () => {
    await expect(
      acrossCompanies("accountLink", () => Paper.create(doc()))
    ).rejects.toThrow(NoCompanyError);
    await expect(
      acrossCompanies("accountLink", () =>
        Paper.updateOne({}, change(), { upsert: true })
      )
    ).rejects.toThrow(NoCompanyError);
    expect(sent).toEqual([]);
  });

  it("refuses unknown reasons", async () => {
    await expect(
      acrossCompanies("because" as any, () => Paper.find({}))
    ).rejects.toThrow(/Not a reason/);
  });
});

describe("the frame", () => {
  it.each([[""], ["a b"], ["../a"], [null], [{ $ne: "a" }]])(
    "refuses %j as a company",
    async (id) => {
      await expect(runAsCompany(id as any, () => 1)).rejects.toThrow(
        NoCompanyError
      );
    }
  );
});

import { describe, it, expect } from "vitest";
import {
  emailAddressFromBody,
  MAX_FILES_PER_ITEM,
  MAX_MESSAGE_LENGTH,
  pickAssetInput,
  pickContentAccess,
  pickContentFields,
  pickMessageInput,
  pickSubmitUpdate,
  sanitizeMembers,
  sanitizeStoredFile,
  sanitizeStoredFiles,
  toObjectIdString,
} from "../submitInput";

const ID = "64b7f0c2a1b2c3d4e5f60718";
const OTHER_ID = "64b7f0c2a1b2c3d4e5f60719";
const pathOf = (submitId: string, name = "a.pdf") =>
  `/user-upload/dashboard/${submitId}/${name}`;
const FILE = { name: "a", filePath: pathOf(ID) };

describe("toObjectIdString", () => {
  it("accepts ids, ObjectId-like values and populated documents", () => {
    expect(toObjectIdString(ID)).toBe(ID);
    expect(toObjectIdString(ID.toUpperCase())).toBe(ID);
    expect(toObjectIdString({ toString: () => ID })).toBe(ID);
    expect(toObjectIdString({ _id: ID, firstName: "Max" })).toBe(ID);
  });

  it("handles objects whose _id points at themselves (mongoose ObjectId)", () => {
    const objectId: { _id?: unknown; toString: () => string } = {
      toString: () => ID,
    };
    objectId._id = objectId;
    expect(toObjectIdString(objectId)).toBe(ID);
  });

  it("rejects everything else", () => {
    for (const value of [
      null,
      undefined,
      "",
      "default",
      42,
      {},
      [],
      "x".repeat(24),
    ]) {
      expect(toObjectIdString(value)).toBeNull();
    }
    let nested: unknown = ID;
    for (let i = 0; i < 10; i++) nested = { _id: nested };
    expect(toObjectIdString(nested)).toBeNull();
  });
});

describe("sanitizeStoredFile", () => {
  it("keeps the known file fields", () => {
    const file = sanitizeStoredFile({
      name: "plan.pdf",
      filePath: "user-upload/dashboard/plan.pdf",
      size: 1234,
      type: "application/pdf",
      status: "uploaded",
      createdAt: "2026-12-08T10:00:00.000Z",
      evil: { $where: "1" },
    });
    expect(file).toEqual({
      name: "plan.pdf",
      filePath: "user-upload/dashboard/plan.pdf",
      size: 1234,
      type: "application/pdf",
      status: "uploaded",
      createdAt: new Date("2026-12-08T10:00:00.000Z"),
    });
  });

  it("drops files without name or path and bad values", () => {
    expect(sanitizeStoredFile({ name: "a" })).toBeNull();
    expect(sanitizeStoredFile("plan.pdf")).toBeNull();
    expect(
      sanitizeStoredFile({
        name: "a",
        filePath: "b",
        size: -1,
        createdAt: "nope",
      })
    ).toEqual({ name: "a", filePath: "b" });
  });

  it("caps the number of files", () => {
    const many = Array.from({ length: MAX_FILES_PER_ITEM + 5 }, (_, i) => ({
      name: `f${i}`,
      filePath: pathOf(ID, `p${i}`),
    }));
    expect(sanitizeStoredFiles(many, ID)).toHaveLength(MAX_FILES_PER_ITEM);
    expect(sanitizeStoredFiles("nope", ID)).toEqual([]);
  });

  it("keeps only files of this Anfrage", () => {
    expect(
      sanitizeStoredFiles(
        [
          FILE,
          { name: "b", filePath: pathOf(OTHER_ID) },
          { name: "c", filePath: "/user-upload/funnel/x/c.pdf" },
          { name: "d", filePath: `${pathOf(ID)}/../../${OTHER_ID}/d.pdf` },
        ],
        ID
      )
    ).toEqual([FILE]);
  });
});

describe("pickMessageInput", () => {
  it("takes text and files, never sender or ids", () => {
    expect(
      pickMessageInput(
        {
          message: "Hallo",
          assets: [FILE],
          sentByUserId: OTHER_ID,
          submitId: OTHER_ID,
          chatId: OTHER_ID,
        },
        ID
      )
    ).toEqual({ message: "Hallo", assets: [FILE] });
  });

  it("takes the id of the browser only if it is one", () => {
    const clientId = "0123456789abcdef";
    expect(pickMessageInput({ message: "a", clientId }, ID)).toEqual({
      message: "a",
      assets: [],
      clientId,
    });
    expect(
      pickMessageInput({ message: "a", clientId: { $ne: null } }, ID)
    ).toEqual({ message: "a", assets: [] });
  });

  it("needs text or a file and caps the length", () => {
    expect(pickMessageInput({ message: "   " }, ID)).toBeNull();
    expect(pickMessageInput({ assets: [] }, ID)).toBeNull();
    expect(pickMessageInput(null, ID)).toBeNull();
    expect(pickMessageInput({ message: " ", assets: [FILE] }, ID)).toEqual({
      message: "",
      assets: [FILE],
    });
    expect(
      pickMessageInput(
        { assets: [{ name: "b", filePath: pathOf(OTHER_ID) }] },
        ID
      )
    ).toBeNull();
    const long = pickMessageInput(
      { message: "x".repeat(MAX_MESSAGE_LENGTH + 10) },
      ID
    );
    expect(long?.message).toHaveLength(MAX_MESSAGE_LENGTH);
  });
});

describe("pickAssetInput", () => {
  it("takes the file and an optional description", () => {
    expect(
      pickAssetInput(
        {
          asset: FILE,
          description: "Foto",
          createdByUserId: OTHER_ID,
          vaultId: OTHER_ID,
        },
        ID
      )
    ).toEqual({ asset: FILE, description: "Foto" });
    expect(pickAssetInput({ asset: { name: "a" } }, ID)).toBeNull();
    expect(pickAssetInput({ asset: FILE }, OTHER_ID)).toBeNull();
  });
});

describe("pickContentFields", () => {
  it("chats and vaults: title, text and position only", () => {
    expect(
      pickContentFields(
        {
          title: "Fragen",
          description: "Text",
          order: 2,
          submitId: OTHER_ID,
          visibility: "public",
          members: [],
          _id: OTHER_ID,
        },
        "chats"
      )
    ).toEqual({ title: "Fragen", description: "Text", order: 2 });
    expect(
      pickContentFields({ description: { rich: true } }, "vaults")
    ).toEqual({});
  });

  it("steps also keep rich text and status badge, their files come separately", () => {
    expect(
      pickContentFields(
        {
          title: "Montage",
          description: { type: "doc" },
          status: { message: "Offen", code: "open", color: "red", extra: 1 },
          assets: [{ name: "a", filePath: "b" }, { name: "x" }],
          submitId: OTHER_ID,
        },
        "steps"
      )
    ).toEqual({
      title: "Montage",
      description: { type: "doc" },
      status: { message: "Offen", code: "open", color: "red" },
    });
  });
});

describe("sanitizeMembers", () => {
  it("keeps valid users with known rights, once each", () => {
    const members = sanitizeMembers([
      {
        userUid: ID,
        userAuthId: "user_1",
        rights: ["read", "write", "admin", "read"],
      },
      { userUid: { _id: ID }, rights: ["assignRights"] },
      { userUid: "default", rights: ["read"] },
      { userUid: OTHER_ID, rights: ["write:chats"], modifiedAt: "2026-12-01" },
      "nope",
    ]);
    expect(members).toHaveLength(2);
    expect(members[0]).toMatchObject({
      userUid: ID,
      userAuthId: "user_1",
      rights: ["read", "write"],
    });
    expect(members[0].modifiedAt).toBeInstanceOf(Date);
    expect(members[1]).toMatchObject({
      userUid: OTHER_ID,
      rights: ["write:chats"],
      modifiedAt: new Date("2026-12-01"),
    });
  });
});

describe("pickContentAccess", () => {
  it("only public / private and cleaned members", () => {
    expect(pickContentAccess({ visibility: "everyone" })).toEqual({});
    expect(
      pickContentAccess({
        visibility: "public",
        members: [{ userUid: ID, rights: ["read"] }],
      })
    ).toMatchObject({
      visibility: "public",
      members: [{ userUid: ID, rights: ["read"] }],
    });
  });

  it("step rights: nested, old write kept, unknown dropped", () => {
    const access = pickContentAccess({
      members: [
        { userUid: ID, rights: ["edit", "bogus"] },
        { userUid: OTHER_ID, rights: ["read", "write"] },
      ],
    });
    expect(access.members?.map((member) => member.rights)).toEqual([
      ["read", "messages", "documents", "edit"],
      ["read", "write"],
    ]);
  });

  it("the Anfrage itself keeps its own rights", () => {
    expect(
      sanitizeMembers([{ userUid: ID, rights: ["read", "edit", "write"] }])[0]
        .rights
    ).toEqual(["read", "write"]);
  });
});

describe("pickSubmitUpdate", () => {
  const none = { all: false, status: false, members: false, content: false };
  const body = {
    _id: OTHER_ID,
    createdAt: "2020-01-01",
    title: "Neu",
    data: { submit: { form: {} } },
    status: { message: "Fertig", code: "done", color: "green" },
    visibility: "public",
    members: [{ userUid: ID, rights: ["read", "write", "bogus"] }],
    emailAddress: "fremd@example.at",
  };

  it("admins: everything except fixed fields, members cleaned", () => {
    const update = pickSubmitUpdate(body, { ...none, all: true });
    expect(update).not.toHaveProperty("_id");
    expect(update).not.toHaveProperty("createdAt");
    expect(update).toMatchObject({
      title: "Neu",
      emailAddress: "fremd@example.at",
      members: [{ userUid: ID, rights: ["read", "write"] }],
    });
  });

  it("nobody makes an Anfrage public, not even an admin", () => {
    expect(pickSubmitUpdate(body, { ...none, all: true })).not.toHaveProperty(
      "visibility"
    );
    expect(
      pickSubmitUpdate(body, {
        all: false,
        status: true,
        members: true,
        content: true,
      })
    ).not.toHaveProperty("visibility");
  });

  it("the customer: answers, title and members — never e-mail, status or visibility", () => {
    const update = pickSubmitUpdate(body, {
      ...none,
      content: true,
      members: true,
    });
    expect(Object.keys(update).sort()).toEqual(["data", "members", "title"]);
  });

  it("each right only unlocks its own fields", () => {
    expect(
      pickSubmitUpdate(
        { ...body, currentStepId: OTHER_ID },
        { ...none, status: true }
      )
    ).toEqual({ currentStepId: OTHER_ID });
    expect(pickSubmitUpdate(body, none)).toEqual({});
  });

  it("the old free-text status is gone: nobody writes it, not even an admin", () => {
    expect(pickSubmitUpdate(body, { ...none, status: true })).toEqual({});
    expect(pickSubmitUpdate(body, { ...none, all: true })).not.toHaveProperty(
      "status"
    );
  });

  it("current step: same right as the status, null clears it", () => {
    expect(
      pickSubmitUpdate({ currentStepId: OTHER_ID }, { ...none, status: true })
    ).toEqual({ currentStepId: OTHER_ID });
    expect(
      pickSubmitUpdate({ currentStepId: null }, { ...none, status: true })
    ).toEqual({ currentStepId: null });
    expect(
      pickSubmitUpdate({ currentStepId: OTHER_ID }, { ...none, all: true })
    ).toEqual({ currentStepId: OTHER_ID });
    // The customer (content, members) cannot set it.
    expect(
      pickSubmitUpdate(
        { currentStepId: OTHER_ID },
        { ...none, content: true, members: true }
      )
    ).toEqual({});
  });

  it("current step: anything but an id or null is ignored, also for admins", () => {
    for (const currentStepId of ["nope", 42, { $gt: "" }, undefined]) {
      expect(
        pickSubmitUpdate({ currentStepId }, { ...none, status: true })
      ).toEqual({});
      expect(
        pickSubmitUpdate({ currentStepId }, { ...none, all: true })
      ).toEqual({});
    }
    expect(
      pickSubmitUpdate({ currentStep: { title: "x" } }, { ...none, all: true })
    ).toEqual({});
  });
});

describe("emailAddressFromBody", () => {
  const answers = (inputValue: unknown) => ({
    submit: {
      form: { a: { uid: "submit-form-email", selected: { inputValue } } },
    },
  });

  it("takes the address itself, else an answer that changes", () => {
    expect(
      emailAddressFromBody({ emailAddress: "a@example.com" }, undefined)
    ).toBe("a@example.com");
    expect(
      emailAddressFromBody(
        { data: answers(" b@example.com ") },
        answers("a@example.com")
      )
    ).toBe("b@example.com");
    expect(
      emailAddressFromBody({ data: answers("b@example.com") }, answers(""))
    ).toBe("b@example.com");
  });

  it("keeps the stored address if the answer is empty or invalid", () => {
    for (const body of [
      { data: answers("") },
      { data: answers("no address") },
      { data: answers(null) },
      {},
      null,
    ]) {
      expect(
        emailAddressFromBody(body, answers("a@example.com"))
      ).toBeUndefined();
    }
  });

  it("ignores an answer that somebody else saved before", () => {
    expect(
      emailAddressFromBody(
        { data: answers("other@example.com") },
        answers("Other@example.com")
      )
    ).toBeUndefined();
  });
});

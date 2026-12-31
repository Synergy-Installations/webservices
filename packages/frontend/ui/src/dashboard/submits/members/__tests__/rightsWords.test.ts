import { describe, expect, it } from "vitest";
import { describeContentRights, describeSubmitRights } from "../rightsWords";

describe("describeSubmitRights", () => {
  it("names reading and writing", () => {
    expect(describeSubmitRights(["read"])).toBe("kann nur lesen");
    expect(describeSubmitRights(["read", "write"])).toBe(
      "kann lesen und schreiben"
    );
  });

  it("names older rights for one part only", () => {
    expect(describeSubmitRights(["read", "write:chats"])).toBe(
      "kann lesen und Nachrichten schreiben"
    );
    expect(describeSubmitRights(["read", "write:chats", "write:vaults"])).toBe(
      "kann lesen, Nachrichten schreiben und Dateien hochladen"
    );
  });

  it("adds managing people", () => {
    expect(describeSubmitRights(["read", "write", "assignRights"])).toBe(
      "kann lesen und schreiben · darf Personen verwalten"
    );
    expect(describeSubmitRights(["assignRights"])).toBe(
      "darf Personen verwalten"
    );
  });

  it("promises nothing without rights", () => {
    expect(describeSubmitRights([])).toBe("hat noch keine Rechte");
    expect(describeSubmitRights(undefined)).toBe("hat noch keine Rechte");
  });
});

describe("describeContentRights", () => {
  const none = {
    read: false,
    messages: false,
    documents: false,
    edit: false,
    assignRights: false,
  };

  it("names what a conversation allows", () => {
    expect(describeContentRights({ ...none, read: true }, "chats")).toBe(
      "kann nur lesen"
    );
    expect(
      describeContentRights(
        { ...none, read: true, messages: true, documents: true, edit: true },
        "chats"
      )
    ).toBe("kann lesen, schreiben, Dateien hochladen und bearbeiten");
  });

  it("never promises writing in a folder", () => {
    expect(
      describeContentRights(
        { ...none, read: true, messages: true, documents: true },
        "vaults"
      )
    ).toBe("kann lesen und Dateien hochladen");
    expect(describeContentRights({ ...none, read: true }, "vaults")).toBe(
      "kann nur ansehen"
    );
  });

  it("does not add reading that was not given", () => {
    expect(describeContentRights({ ...none, documents: true }, "steps")).toBe(
      "kann Dateien hochladen"
    );
    expect(describeContentRights(none, "steps")).toBe("hat noch keine Rechte");
  });
});

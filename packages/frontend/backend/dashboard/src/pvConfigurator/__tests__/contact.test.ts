import { describe, expect, it } from "vitest";
import { contactProblem, parseContact, PvContact } from "../contact";

const contact: PvContact = {
  name: "Max Beispiel",
  email: "max@example.com",
  phone: "+43 660 1234567",
  address: "",
  message: "",
};

describe("contactProblem", () => {
  it("names the first field that is missing", () => {
    expect(contactProblem(contact)).toBeNull();
    expect(contactProblem({ ...contact, name: " " })).toBe("name");
    expect(contactProblem({ ...contact, phone: "12" })).toBe("phone");
  });

  it.each([
    "max",
    "max@example",
    "a@example.com, b@example.com",
    "Max <max@example.com>",
  ])("refuses %s as an e-mail address", (email) => {
    expect(contactProblem({ ...contact, email })).toBe("email");
  });
});

describe("parseContact", () => {
  it("trims, cuts and drops line breaks where they do not belong", () => {
    expect(
      parseContact({
        ...contact,
        name: " Max\r\nBcc: x@example.com ",
        message: `Zeile 1\nZeile 2${"x".repeat(5000)}`,
        extra: "nicht übernehmen",
      })
    ).toEqual({
      ...contact,
      name: "Max Bcc: x@example.com",
      message: `Zeile 1\nZeile 2${"x".repeat(1985)}`,
    });
  });

  it("refuses anything incomplete", () => {
    for (const input of [null, "x", {}, { ...contact, email: 5 }]) {
      expect(parseContact(input)).toBeNull();
    }
  });
});

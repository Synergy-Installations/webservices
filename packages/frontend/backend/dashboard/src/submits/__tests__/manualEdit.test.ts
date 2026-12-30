import { describe, expect, it } from "vitest";
import {
  bookingContact,
  isSameEmail,
  manualFormValues,
  withContactAnswers,
  withoutOldCustomer,
} from "../manualEdit";

const manual = {
  firstName: "Anna",
  lastName: "Berger",
  phone: "0660 1",
  address: "Weg 1",
  services: ["Speicher"],
};
const answers = (values: Record<string, string>) => ({
  submit: {
    title: "Kontakt",
    form: Object.fromEntries(
      Object.entries(values).map(([uid, inputValue], index) => [
        `f${index}`,
        { uid, title: uid, selected: { questionTitle: "?", inputValue } },
      ])
    ),
  },
  other: null,
});

describe("manualFormValues", () => {
  it("starts with what was typed", () => {
    expect(manualFormValues({ manual, data: answers({}) })).toEqual({
      firstName: "Anna",
      lastName: "Berger",
      phone: "0660 1",
      address: "Weg 1",
    });
  });

  it("starts with what the dashboard shows if the questionnaire has it", () => {
    const data = answers({
      "submit-form-name": "Anna Maria Huber",
      "submit-form-telephone": "0660 2",
      "submit-form-textarea-address": " ",
    });
    expect(manualFormValues({ manual, data })).toEqual({
      firstName: "Anna",
      lastName: "Maria Huber",
      phone: "0660 2",
      address: "Weg 1",
    });
    const one = answers({ "submit-form-name": "Huber" });
    expect(manualFormValues({ manual, data: one })).toMatchObject({
      firstName: "",
      lastName: "Huber",
    });
  });
});

describe("withContactAnswers", () => {
  const contact = {
    name: "Anna Berger",
    email: "neu@example.com",
    phone: "0660 3",
    address: "Weg 1",
  };

  it("changes answers that would hide the new value, nothing else", () => {
    const data = answers({
      "submit-form-telephone": "0660 2",
      "submit-form-textarea-address": "",
      "submit-form-other": "bleibt",
    });
    const before = structuredClone(data);
    const next = withContactAnswers(data, contact) as typeof data;
    const [phone, address, other] = Object.values(next.submit.form);
    expect(phone).toEqual({
      uid: "submit-form-telephone",
      title: "submit-form-telephone",
      selected: { questionTitle: "?", inputValue: "0660 3" },
    });
    expect(address.selected.inputValue).toBe("");
    expect(other.selected.inputValue).toBe("bleibt");
    expect(next.other).toBeNull();
    expect(data).toEqual(before);
  });

  it("is null when there is nothing to change", () => {
    expect(withContactAnswers(answers({}), contact)).toBeNull();
    expect(
      withContactAnswers(
        answers({ "submit-form-telephone": "0660 3" }),
        contact
      )
    ).toBeNull();
    expect(withContactAnswers(undefined, contact)).toBeNull();
  });
});

it("compares addresses however they are written", () => {
  expect(isSameEmail(" Anna@Example.com ", "anna@example.com")).toBe(true);
  expect(isSameEmail("", null)).toBe(true);
  expect(isSameEmail("anna@example.com", "")).toBe(false);
});

describe("withoutOldCustomer", () => {
  const customer = { userUid: "old", rights: ["read", "write"] };
  const office = { userUid: "me", rights: ["read", "write", "assignRights"] };

  it("takes the old customer off", () => {
    expect(withoutOldCustomer([customer, office], ["old", "old2"])).toEqual({
      members: [office],
      removedIds: ["old", "old2"],
      staysMember: false,
    });
  });

  it("keeps who runs the Anfrage, even with the old address", () => {
    expect(withoutOldCustomer([customer, office], ["me"])).toEqual({
      members: [customer, office],
      removedIds: [],
      staysMember: true,
    });
  });
});

describe("bookingContact", () => {
  it("has the new contact, but never empties a required field", () => {
    const submit = { manual, emailAddress: "a@example.com" };
    expect(bookingContact(submit)).toEqual({
      customerName: "Anna Berger",
      address: "Weg 1",
      phone: "0660 1",
      email: "a@example.com",
    });
    expect(
      bookingContact({
        manual: { ...manual, firstName: "", lastName: "", address: "" },
      })
    ).toEqual({ phone: "0660 1", email: "" });
  });
});

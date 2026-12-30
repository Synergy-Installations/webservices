import { describe, it, expect } from "vitest";
import { stepParticipants } from "../stepParticipants";

const people = [
  { _id: "a", firstName: "Max", lastName: "Muster" },
  { _id: "b", firstName: null, lastName: "Berger" },
  { _id: "c", firstName: " ", lastName: null, emailAddress: "info@firma.at" },
  { _id: "d", firstName: null, lastName: null },
];

describe("stepParticipants", () => {
  it("first names, else initials, with the full name for the tooltip", () => {
    expect(
      stepParticipants(
        [
          { userUid: "a" },
          { userUid: "b" },
          { userUid: "c" },
          { userUid: "d" },
        ],
        people
      )
    ).toEqual([
      { id: "a", short: "Max", full: "Max Muster" },
      { id: "b", short: "B", full: "Berger" },
      { id: "c", short: "I", full: "info@firma.at" },
      { id: "d", short: "?", full: "?" },
    ]);
  });

  it("leaves out unknown people and repeats", () => {
    const oid = { toString: () => "a" };
    expect(
      stepParticipants(
        [{ userUid: oid }, { userUid: "a" }, { userUid: "x" }],
        people
      )
    ).toEqual([{ id: "a", short: "Max", full: "Max Muster" }]);
    expect(stepParticipants(undefined, people)).toEqual([]);
  });
});

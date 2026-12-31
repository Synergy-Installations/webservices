import { describe, expect, it } from "vitest";
import { search } from "../search";
import {
  compact,
  dayLabel,
  descriptionText,
  linkTo,
  momentLabel,
  spanLabel,
} from "../shape";

describe("what Claude gets", () => {
  it("has no empty fields, but every no and every zero", () => {
    expect(
      compact({
        a: null,
        b: "",
        c: [],
        d: { e: undefined },
        f: false,
        g: 0,
        h: [{ i: "" }, { j: 1 }],
      })
    ).toEqual({ f: false, g: 0, h: [{ j: 1 }] });
  });

  it("has the text of a description line by line", () => {
    const text = (value: string) => ({ type: "text", text: value });
    const paragraph = (...content: object[]) => ({
      type: "paragraph",
      content,
    });
    expect(
      descriptionText({
        type: "doc",
        content: [
          paragraph(text("Gerüst "), text("bestellen")),
          { type: "paragraph" },
          {
            type: "bulletList",
            content: [
              { type: "listItem", content: [paragraph(text("Leiter"))] },
              {
                type: "listItem",
                content: [
                  paragraph(text("Seil"), { type: "hardBreak" }, text("20 m")),
                ],
              },
            ],
          },
        ],
      })
    ).toBe("Gerüst bestellen\nLeiter\nSeil\n20 m");
    expect(descriptionText("Alter Text")).toBe("Alter Text");
    expect(descriptionText(null)).toBe("");
  });

  it("has days with their weekday, in Vienna", () => {
    expect(dayLabel("2027-02-01")).toBe("Mo., 01.02.2027");
    expect(dayLabel("1. Februar")).toBeNull();
    expect(momentLabel("2026-12-31T23:30:00Z")).toBe("Fr., 01.01.2027, 00:30");
    expect(momentLabel(null)).toBeNull();
    expect(spanLabel("2027-02-01", "2027-02-03")).toBe(
      "Mo., 01.02.2027 bis Mi., 03.02.2027"
    );
    expect(spanLabel("2027-02-01", "2027-02-01")).toBe("Mo., 01.02.2027");
  });

  it("has links the dashboard knows", () => {
    expect(linkTo.submit("1")).toBe("/dashboard/submits/1");
    expect(linkTo.stepChat("1", "2")).toBe("/dashboard/submits/1/steps/2/chat");
  });
});

describe("looking for an Anfrage", () => {
  const entries = [
    { name: "PV-Anlage – Anna Müller", text: "Hauptstraße 1, 1010 Wien" },
    { name: "Dach – Bernd Mueller", text: "Seeweg 2, 4020 Linz" },
    { name: "Speicher – Carla Huber", text: "Müllerweg 3, 1010 Wien" },
  ];
  const names = (query: string) =>
    search(entries, query).found.map(({ name }) => name.split(" – ")[1]);

  it("does not care how an umlaut is typed, and puts names first", () => {
    expect(names("Müller")).toEqual([
      "Anna Müller",
      "Bernd Mueller",
      "Carla Huber",
    ]);
    expect(names("die Anfrage von Frau MÜLLER in der Hauptstrasse")).toEqual([
      "Anna Müller",
    ]);
  });

  it("finds something close if nothing has all the words", () => {
    expect(search(entries, "Müller Linz")).toMatchObject({ isExact: true });
    const close = search(entries, "Huber Graz");
    expect(close.isExact).toBe(false);
    expect(close.found.map(({ name }) => name)).toEqual([
      "Speicher – Carla Huber",
    ]);
    expect(search(entries, "Graz").found).toEqual([]);
    expect(names("")).toHaveLength(3);
  });
});

import { describe, expect, it } from "vitest";
import {
  officeMail,
  PvMailInput,
  submitTitle,
  visitorMail,
} from "@com.synergy/frontend-backend-dashboard/pvMail";
import {
  EMPTY_PV_PLAN,
  newPvArea,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { textsIn } from "./texts";

const german = textsIn("at-AT");
const input: PvMailInput = {
  plan: {
    ...EMPTY_PV_PLAN,
    situation: "house",
    areas: [{ ...newPvArea("area-1"), areaM2: 60 }],
    size: { kwp: 8, storageKwh: 10 },
    system: "B",
  },
  contact: {
    name: "Max Beispiel",
    email: "max@example.com",
    phone: "+43 660 1234567",
    address: "Beispielweg 1",
    message: "Erste Zeile\n<b>Zweite</b> Zeile",
  },
  // Invented prices.
  guide: {
    status: "ok",
    customerType: "private",
    stand: "2026-01-31",
    prices: [
      { system: "A", from: 1000, to: 1500 },
      { system: "B", from: 2000, to: 2500 },
    ],
  },
  exact: [
    { system: "A", net: 1041, total: 1249 },
    { system: "B", net: 1875, total: 2250 },
  ],
  submitId: "65a1b2c3d4e5f60718293a4b",
};
const spaces = (text: string): string => text.replace(/ /g, " ");

describe("visitorMail", () => {
  it("shows the range of the chosen system, never the list price", () => {
    const { html, text } = visitorMail(input, german, "at-AT");
    for (const part of [html, text].map(spaces)) {
      expect(part).toContain("2.000 € bis 2.500 €");
      expect(part).toContain("kein Kostenvoranschlag");
      expect(part).toContain("/dashboard/submits/65a1b2c3d4e5f60718293a4b/");
      expect(part).not.toContain("1.875");
      expect(part).not.toContain("2.250");
    }
  });

  it("does not repeat what was typed freely", () => {
    const { html, text } = visitorMail(input, german, "at-AT");
    for (const part of [html, text]) {
      expect(part).toContain("Guten Tag Max Beispiel,");
      expect(part).not.toContain("Zeile");
      expect(part).not.toContain("Beispielweg");
    }
    for (const name of ["Gewinn: www.example.com", "https://example.com"]) {
      const mail = visitorMail(
        { ...input, contact: { ...input.contact, name } },
        german,
        "at-AT"
      );
      expect(mail.text.startsWith("Guten Tag,\n")).toBe(true);
      expect(mail.html).not.toContain("example.com");
    }
  });

  it("works in English and without a price", () => {
    const { subject, text } = visitorMail(
      { ...input, guide: { status: "personal", reason: "size" }, exact: null },
      textsIn("en"),
      "en"
    );
    expect(subject).toBe("Your PV request to SYNERGIE");
    expect(text).toContain("Dear Max Beispiel,");
    expect(text).not.toContain("€");
  });
});

describe("officeMail", () => {
  it("shows contact, message and both prices", () => {
    const mail = officeMail(input, german);
    const text = spaces(mail.text);
    expect(mail.subject).toBe("Neue PV-Anfrage: Max Beispiel");
    expect(text).toContain("Adresse: Beispielweg 1");
    expect(text).toContain("B (gewählt): Website: 2.000 € bis 2.500 €");
    expect(text).toContain("Preisliste: 1.875 € netto, 2.250 € inkl. USt");
    expect(text).toContain("Preisstand 31.01.2026");
  });

  it("escapes what was typed", () => {
    const { html } = officeMail(input, german);
    expect(html).toContain("Erste Zeile<br>&lt;b&gt;Zweite&lt;/b&gt; Zeile");
    expect(html).not.toContain("<b>");
  });

  it("says when the website showed no price", () => {
    const { text } = officeMail(
      { ...input, guide: { status: "personal", reason: "roof" }, exact: null },
      german
    );
    expect(text).toContain("kein Richtwert");
  });
});

describe("submitTitle", () => {
  it("names the system", () => {
    expect(spaces(submitTitle(input.plan, german))).toBe(
      "PV-Anlage 8 kWp mit 10 kWh Speicher"
    );
    expect(submitTitle(EMPTY_PV_PLAN, german)).toBe("PV-Anlage");
  });
});

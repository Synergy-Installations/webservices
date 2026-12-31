import { describe, expect, it } from "vitest";
import { documentPage } from "../../pdf/layout";
import { EMPTY_COMPANY } from "../../platform/company";
import { offerForCustomer, offersForCustomer } from "../customerView";
import { buildOfferAnswerMail, buildOfferMail } from "../offerMail";
import { offerDocument, offerFilename } from "../offerPdf";
import {
  exampleContent,
  exampleLine,
  exampleOffer,
  SECRETS,
} from "./exampleOffer";

const TODAY = "2027-03-10";
const options = { acceptOnline: true, today: TODAY };

/** Nothing of this may ever reach a customer. */
const FORBIDDEN = [
  ...["purchase", "markup", "margin", "provenance", "assumed", "source"],
  ...["internalNote", "openQuestions", "calculation", "priceCheck"],
  ...["fromClaude", "articleId", "writtenBy", "sentTo", "SECRET-USER"],
  ...["GEHEIM", SECRETS.question, "7777", "33.3", "33,3"],
];

/** What somebody can read of a page, without styles and tags. */
const readable = (html: string) =>
  html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]*>/g, " ");

const withSecrets = exampleOffer("sent", {
  content: exampleContent({
    lines: [
      exampleLine(),
      exampleLine({ id: "x", optional: true, description: "Wallbox" }),
    ],
    calculation: { hours: 12 } as never,
  }),
});

describe("what a customer gets", () => {
  it("has no Einkaufspreis, Aufschlag, note or check", () => {
    const answer = JSON.stringify(offersForCustomer([withSecrets], options));
    for (const word of FORBIDDEN) expect(answer).not.toContain(word);
    expect(answer).toContain("Maria Muster");
  });

  it("has exactly these fields", () => {
    const offer = offerForCustomer(withSecrets, options);
    expect(Object.keys(offer).sort()).toEqual([
      "_id",
      "answer",
      "canAnswer",
      "date",
      "groups",
      "kind",
      "lines",
      "number",
      "recipient",
      "status",
      "tax",
      "texts",
      "title",
      "tolerancePercent",
      "totals",
      "validUntil",
      "version",
    ]);
    expect(Object.keys(offer.lines[0]).sort()).toEqual([
      "description",
      "group",
      "id",
      "netCents",
      "optional",
      "quantity",
      "type",
      "unit",
      "unitCents",
    ]);
  });

  it("does not count what is optional", () => {
    const { totals, lines } = offerForCustomer(withSecrets, options);
    expect(lines).toHaveLength(2);
    expect(totals).toEqual({
      netCents: 1036_70,
      taxCents: 207_34,
      grossCents: 1244_04,
    });
  });

  it("is never a draft, and of an old version only that it is gone", () => {
    const { offers, gone } = offersForCustomer(
      [
        exampleOffer("draft"),
        exampleOffer("released"),
        exampleOffer("sent"),
        exampleOffer("withdrawn"),
        exampleOffer("withdrawn", {
          release: {
            ...exampleOffer("withdrawn").release,
            sent: exampleOffer("sent").release.sent,
          },
        }),
      ],
      options
    );
    expect(offers.map(({ status }) => status)).toEqual(["released", "sent"]);
    expect(gone).toEqual([
      {
        _id: "1".repeat(24),
        number: "2027-004",
        version: 1,
        status: "withdrawn",
      },
    ]);
  });

  it("does not say „Auf Eis“, but nothing can be accepted then", () => {
    const offer = exampleOffer("sent", { onHoldSince: "2027-03-02" });
    expect(offerForCustomer(offer, options)).toMatchObject({
      status: "sent",
      canAnswer: false,
    });
  });

  it("can be accepted only if that is switched on", () => {
    const can = (acceptOnline: boolean) =>
      offerForCustomer(exampleOffer(), { acceptOnline, today: TODAY })
        .canAnswer;
    expect(can(true)).toBe(true);
    expect(can(false)).toBe(false);
  });
});

describe("the PDF", () => {
  const html = (offer = withSecrets) => {
    const { landscape, timeoutMs, ...page } = {
      landscape: false,
      timeoutMs: 0,
      ...offerDocument(offerForCustomer(offer, options)),
    };
    expect([landscape, timeoutMs]).toEqual([false, 0]);
    return documentPage({ ...page, company: EMPTY_COMPANY, logo: null });
  };

  it("has the same sums and nothing for the office", () => {
    const page = html();
    for (const text of [
      "2027-004",
      "Maria Muster",
      "Summe Bauleistung",
      "1.036,70 €",
      "Umsatzsteuer 20 %",
      "207,34 €",
      "1.244,04 €",
      "Auf Wunsch dazu",
      "31.03.2027",
    ]) {
      expect(page).toContain(text);
    }
    for (const word of FORBIDDEN) expect(readable(page)).not.toContain(word);
  });

  it("says that a Richtwert is not binding, and why there is no tax", () => {
    const page = html(
      exampleOffer("sent", {
        content: exampleContent({
          kind: "estimate",
          tolerancePercent: 15,
          tax: { rate: 0, reason: "Reverse Charge" },
        }),
      })
    );
    expect(page).toContain("unverbindlicher Richtwert, ± 15 %");
    expect(page).toContain("Reverse Charge");
    expect(page).toContain("Umsatzsteuer 0 %");
  });

  it("cannot be broken by what somebody typed", () => {
    const page = html(
      exampleOffer("sent", {
        content: exampleContent({
          title: "<script>alert(1)</script>",
          texts: { ...exampleContent().texts, service: "<b>x</b>\nzweite" },
        }),
      })
    );
    expect(page).not.toContain("<script>");
    expect(page).toContain("&lt;b&gt;x&lt;/b&gt;<br>zweite");
  });

  it("has a name with the number", () => {
    expect(offerFilename({ number: "2027-004", version: 1 })).toBe(
      "Angebot 2027-004.pdf"
    );
    expect(offerFilename({ number: "2027-004", version: 2 })).toBe(
      "Angebot 2027-004 Fassung 2.pdf"
    );
  });
});

describe("the mails", () => {
  const url = "https://example.com/at-AT/dashboard/submits/1/angebot";
  it("tell the customer without amounts", () => {
    const mail = buildOfferMail({
      offer: offerForCustomer(withSecrets, options),
      url,
      hasAccount: false,
      companyName: "Synergie Montagen",
    });
    expect(mail.subject).toBe("Ihr Angebot 2027-004 von Synergie Montagen");
    expect(mail.text).toContain(url);
    expect(mail.text).toContain("31.03.2027");
    expect(mail.text).not.toContain("€");
    for (const word of FORBIDDEN) {
      expect(readable(mail.html)).not.toContain(word);
    }
  });

  it("tell the office who answered what", () => {
    const mail = buildOfferAnswerMail({
      number: "2027-004",
      project: "PV-Anlage – Maria Muster",
      url,
      answer: {
        accepted: false,
        name: "Maria Muster",
        reason: "Zu teuer",
        at: new Date(),
        online: true,
        version: 1,
        byUserId: "u",
      },
    });
    expect(mail.subject).toContain("abgelehnt");
    expect(mail.text).toContain("Zu teuer");
  });
});

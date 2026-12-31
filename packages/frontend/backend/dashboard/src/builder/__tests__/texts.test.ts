import { describe, expect, it } from "vitest";
import { ownBlock } from "../textBlocks";
import { plainText } from "../textFormat";
import {
  parseTextSetup,
  placeholdersOf,
  readTextSetup,
  sampleValues,
  standardWords,
  TEXT_KEYS,
  textChanges,
  textDefinition,
  textErrors,
  type TextKey,
} from "../texts";
import { previewMail, sampleMail } from "../textSamples";
import { invoiceDocument } from "../../closing/invoicePdf";
import { offerDocument } from "../../offers/offerPdf";
import { handoverBody, paperBody } from "../../documents/paperPage";
import { ownRequestText } from "../../material/materialRequest";
import { textsFor } from "../../offers/createContent";
import type { CalculationInput } from "../../offers/calculation";

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
/** What one reads of a mail. */
const visible = (html: string) =>
  squash(
    html
      .replace(/<(style|title)[\s\S]*?<\/\1>/g, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/ ([,.])/g, "$1")
  );
const words = (text: string) => squash(text).split(" ").sort();
const OPERATOR = { "firma.name": "Synergie Montagen" };
const MAILS = TEXT_KEYS.filter((key) => textDefinition(key).subject !== null);

describe("the standard texts", () => {
  it.each(MAILS)("%s says the same as the program", (key) => {
    const standard = sampleMail(key, null);
    const own = previewMail(key, standardWords(key), OPERATOR);
    expect(standard, "a sample is missing").not.toBeNull();
    expect(own?.subject).toBe(standard?.subject);
    // The button may stand somewhere else, but no word is missing.
    expect(words(own?.text ?? "")).toEqual(words(standard?.text ?? ""));
  });

  it.each(MAILS.filter((key) => !key.startsWith("appointment")))(
    "%s looks the same",
    (key) => {
      expect(
        words(
          visible(previewMail(key, standardWords(key), OPERATOR)?.html ?? "")
        )
      ).toEqual(words(visible(sampleMail(key, null)?.html ?? "")));
    }
  );

  it.each(TEXT_KEYS)("%s passes its own check", (key) => {
    expect(textErrors(key, standardWords(key))).toEqual({});
    for (const { label, sample } of Object.values(placeholdersOf(key))) {
      expect(label && sample).toBeTruthy();
    }
  });

  it("an offer and the Abschlussmappe begin as in the program", () => {
    expect(standardWords("offerIntro").body).toBe(
      textsFor({
        variant: "complete",
        components: [],
        surcharges: [],
      } as unknown as CalculationInput).intro
    );
    expect(handoverBody([]).toString()).toContain(
      standardWords("handoverIntro").body
    );
  });
});

const setup = (key: TextKey, subject: string, body: string) =>
  parseTextSetup({ texts: { [key]: { subject, body } } });

describe("own texts", () => {
  it("only what differs is kept", () => {
    const standard = standardWords("offer");
    expect(setup("offer", standard.subject, standard.body)).toEqual({
      value: { texts: {} },
    });
    const answer = setup("offer", " Ihr  Angebot ", "Hallo,\r\nfertig.");
    expect(answer).toEqual({
      value: {
        texts: { offer: { subject: "Ihr Angebot", body: "Hallo,\nfertig." } },
      },
    });
    expect(
      textChanges(readTextSetup(null), (answer as any).value).map(
        ({ key }) => key
      )
    ).toEqual(["Angebot: Betreff", "Angebot"]);
  });

  it("names a placeholder there is not, and what has to stay", () => {
    expect(setup("offer", "Hallo", "{{kunde.vorname}}")).toEqual({
      errors: {
        "offer.body":
          "Diesen Platzhalter gibt es hier nicht: {{kunde.vorname}}",
      },
    });
    expect(setup("offer", "{{angebot nummer}}", "Hallo")).toMatchObject({
      errors: { "offer.subject": expect.stringContaining("Platzhalter") },
    });
    expect(setup("message", "Neu", "Es gibt etwas.")).toEqual({
      errors: { "message.body": "Das muss im Text bleiben: Die Nachricht." },
    });
    expect(setup("offer", "", "")).toEqual({
      errors: {
        "offer.subject": "Bitte einen Betreff eintragen.",
        "offer.body": "Bitte einen Text eintragen.",
      },
    });
    // On paper a part may be empty.
    expect(setup("offerIntro", "", "")).toEqual({
      value: { texts: { offerIntro: { subject: "", body: "" } } },
    });
    expect(parseTextSetup({ texts: { constructor: {} } })).toHaveProperty(
      "errors"
    );
  });

  it("a stored text that no longer fits is that of the program again", () => {
    expect(
      readTextSetup({
        texts: {
          offer: { subject: "Neu", body: "{{weg}}" },
          added: { subject: "Neu", body: "Hallo" },
          gibtEsNicht: { subject: "a", body: "b" },
        },
      })
    ).toEqual({ texts: { added: { subject: "Neu", body: "Hallo" } } });
  });

  it("numbers, days and buttons stay, whatever somebody writes", () => {
    const text = { subject: "Hallo", body: "Hallo." };
    const offer = previewMail("offer", text);
    expect(offer?.text).toContain("Nummer: 2027-004");
    expect(offer?.text).toContain("Angebot ansehen: https://example.com");
    const appointment = previewMail("appointmentBooked", text);
    for (const part of [appointment?.text, appointment?.html]) {
      expect(part).toContain("01.03.2027");
      expect(part).toContain("Musterweg 1");
    }
  });

  it("nothing anybody writes becomes HTML", () => {
    for (const key of MAILS) {
      const { required = [] } = textDefinition(key);
      const mail = previewMail(
        key,
        {
          subject: "<i>x</i>",
          body: `<img src=x onerror=alert(1)> ${required.map((name) => `{{${name}}}`).join(" ")} {{firma.name}}`,
        },
        { "firma.name": "<script>x</script>" }
      );
      expect(mail?.html).not.toContain("<img src=x");
      expect(mail?.html).not.toContain("<script>x");
      expect(mail?.html).toContain("&lt;script&gt;x");
    }
  });

  it("a request to a dealer has the list where the placeholder was", () => {
    expect(
      ownRequestText(
        {
          subject: "Anfrage {{material.anzahl}}",
          body: "Bitte um Preise:\n\n{{material.liste}}\n\nDanke, {{firma.name}}",
          common: { "firma.name": "Muster" },
        },
        1
      )
    ).toEqual({
      subject: "Anfrage 1 Position",
      intro: "Bitte um Preise:",
      outro: "Danke, Muster",
      place: "",
    });
  });
});

describe("parts of papers", () => {
  const block = (body: string) => ({ subject: "", body });
  const offer = {
    kind: "detail",
    number: "2027-004",
    version: 1,
    title: "Anlage",
    recipient: "Eva Muster\nMusterweg 1",
    validUntil: "2027-03-31",
    date: null,
    tax: { rate: 20 },
    lines: [],
    groups: [],
    totals: { netCents: 0, taxCents: 0, grossCents: 0 },
    texts: {
      intro: "",
      service: "",
      excluded: "",
      assumptions: "",
      payment: "",
    },
  } as unknown as Parameters<typeof offerDocument>[0];

  it("change nothing as long as nobody wrote them", () => {
    expect(ownBlock(undefined, {})).toBeNull();
    expect(ownBlock(block(""), {})).toBeNull();
    expect(offerDocument(offer).body.toString()).not.toContain("margin-top");
  });

  it("stand in the offer, with their values and without HTML", () => {
    const body = offerDocument(offer, {
      offerClosing: block("Danke, {{kunde.name}}!"),
      offerFootnote: block("Nr. {{angebot.nummer}} <b>"),
    }).body.toString();
    expect(body).toContain("Danke, Eva Muster!");
    expect(body).toContain("Nr. 2027-004 &lt;b&gt;");
  });

  it("stand on an invoice below the account; not under a Storno", () => {
    const invoice = (kind: string) =>
      ({
        number: "2027-0012",
        issuedOn: "2027-03-01",
        cancels: null,
        content: {
          kind,
          title: "Montage",
          recipient: "Eva Muster",
          customerType: "private",
          customerUid: "",
          offerNumber: "",
          serviceFrom: null,
          serviceTo: null,
          paymentDays: 14,
          intro: "",
          note: "",
          tax: { rate: 20 },
          lines: [
            {
              id: "1",
              description: "Montage",
              detail: "",
              quantity: 1,
              unit: "flat",
              unitCents: 10000,
              price: null,
            },
          ],
          deductions: [],
        },
      }) as unknown as Parameters<typeof invoiceDocument>[0];
    const company = { iban: "", uid: "" } as Parameters<
      typeof invoiceDocument
    >[1];
    const own = { invoiceClosing: block("Danke für {{rechnung.titel}}!") };
    const body = invoiceDocument(invoice("full"), company, own).body.toString();
    expect(body.indexOf("Danke für Montage!")).toBeGreaterThan(
      body.indexOf("Bitte überweisen")
    );
    expect(
      invoiceDocument(invoice("cancellation"), company, own).body.toString()
    ).not.toContain("Danke für");
  });

  it("stand on the papers of a project", () => {
    const body = paperBody(
      {
        kind: "workReport",
        values: { project: "Dach Muster", customer: "Eva Muster" },
      } as unknown as Parameters<typeof paperBody>[0],
      [],
      {
        paperIntro: block("{{unterlage.name}} für {{kunde.name}}"),
        paperFootnote: block("Seite von uns"),
      }
    ).toString();
    expect(body).toContain("Arbeitsdokumentation für Eva Muster");
    expect(body).toContain("Seite von uns");
  });

  it("the samples fill every placeholder", () => {
    for (const key of TEXT_KEYS) {
      const all = Object.keys(placeholdersOf(key))
        .map((name) => `{{${name}}}`)
        .join("\n\n");
      expect(plainText(all, sampleValues(key))).not.toContain("{{");
    }
  });
});

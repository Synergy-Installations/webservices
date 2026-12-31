/**
 * „Eigene Texte“: every text a company can write itself, with the wording of
 * the program as its standard. Pure, for the server and the browser.
 *
 * The mails themselves are still made where they always were; a builder takes
 * the text of the company as its last argument (`OwnText`). What must not be
 * missing (numbers, days, buttons, how to log in) is not part of the text but
 * added by the builder; `always` says so on the page. A test compares each
 * standard with what the builder says without an own text.
 */
import type { NamedChange } from "../platform/features";
import { isObject } from "../platform/inputs";
import { brokenPlaceholders, placeholdersIn } from "./textFormat";

export const TEXT_GROUPS = {
  customer: "An Kunden",
  team: "An Mitarbeiter und Teams",
  office: "Ans Büro",
  dealer: "An Händler",
  papers: "Auf Papieren (PDF)",
} as const;
export type TextGroup = keyof typeof TEXT_GROUPS;

interface Placeholder {
  /** On its button. */
  label: string;
  /** In the preview. */
  sample: string;
}

export interface TextDefinition {
  name: string;
  group: TextGroup;
  /** When it goes out, or where it stands. */
  when: string;
  /** Null: no mail, so it has none. */
  subject: string | null;
  body: string;
  placeholders: Record<string, Placeholder>;
  /** Has to stay in the text. */
  required?: readonly string[];
  /** Added in any case, below the text. */
  always: string;
}

/** In every text. */
export const COMMON_PLACEHOLDERS: Record<string, Placeholder> = {
  "firma.name": { label: "Name der Firma", sample: "Muster Montagen" },
  "firma.telefon": { label: "Telefon der Firma", sample: "+43 1 000 00 00" },
  "firma.mail": { label: "E-Mail der Firma", sample: "buero@example.com" },
};

const PROJECT = {
  "projekt.name": { label: "Projekt", sample: "Dach Muster" },
};
const RECIPIENT = {
  "empfaenger.name": { label: "Name der Person", sample: "Anna Berger" },
};
const SENDER = {
  "absender.name": { label: "Wer es auslöst", sample: "Max Muster" },
};
const RIGHTS = {
  rechte: { label: "Rechte", sample: "Lesen, Schreiben" },
};
const CUSTOMER = {
  "kunde.name": { label: "Name des Kunden", sample: "Eva Muster" },
};
const APPOINTMENT = {
  ...CUSTOMER,
  "termin.tage": {
    label: "Tage der Montage",
    sample: "Mo., 01.03.2027 – Di., 02.03.2027",
  },
  "termin.dauer": { label: "Dauer", sample: "2 Arbeitstage" },
  "termin.adresse": { label: "Montageort", sample: "Musterweg 1, 1010 Wien" },
};
const UNTIL = {
  "termin.bis": { label: "Reserviert bis", sample: "Do., 25.02.2027" },
};

const appointment = (
  name: string,
  when: string,
  subject: string,
  body: string,
  placeholders: TextDefinition["placeholders"] = APPOINTMENT
): TextDefinition => ({
  name,
  group: "customer",
  when,
  subject,
  body,
  placeholders,
  always: "Tage, Montageort, Team und der Knopf „Zum Montagetermin“",
});

const paper = (
  name: string,
  when: string,
  placeholders: TextDefinition["placeholders"],
  always: string,
  body = ""
): TextDefinition => ({
  name,
  group: "papers",
  when,
  subject: null,
  body,
  placeholders,
  always,
});

const OFFER = {
  ...CUSTOMER,
  "angebot.nummer": { label: "Nummer des Angebots", sample: "2027-004" },
  "angebot.titel": {
    label: "Worum es geht",
    sample: "Photovoltaik-Anlage mit 10 kWp",
  },
  "angebot.gueltig": { label: "Gültig bis", sample: "31.03.2027" },
};
const INVOICE = {
  ...CUSTOMER,
  "rechnung.nummer": { label: "Nummer der Rechnung", sample: "2027-0012" },
  "rechnung.titel": {
    label: "Worum es geht",
    sample: "Photovoltaik-Anlage mit 10 kWp",
  },
};
/** What goes to the customer about an invoice. */
const LETTER = {
  ...INVOICE,
  "rechnung.datum": { label: "Datum der Rechnung", sample: "01.03.2027" },
  "zahlung.betrag": { label: "Was noch zu zahlen ist", sample: "1.200,00 €" },
  "zahlung.bis": { label: "Zu zahlen bis", sample: "15.03.2027" },
};
const LETTER_ALWAYS =
  "Das PDF der Rechnung, Betrag, Frist, Kontodaten und Verwendungszweck";
const PAPER = {
  ...PROJECT,
  ...CUSTOMER,
  "unterlage.name": {
    label: "Name der Unterlage",
    sample: "Arbeitsdokumentation",
  },
};
const SIGNED = {
  ...PROJECT,
  "unterlage.name": {
    label: "Was unterschrieben ist",
    sample: "Abnahmeprotokoll vom 01.03.2027",
  },
  "unterschrift.zeit": {
    label: "Wann unterschrieben",
    sample: "01.03.2027, 14:05 Uhr",
  },
  "unterschrift.namen": {
    label: "Wer unterschrieben hat",
    sample: "Eva Muster, Max Muster",
  },
};
const OFFER_ALWAYS = "Leistungen, Preise, Steuer und Gültigkeit";
const INVOICE_ALWAYS =
  "Nummer, Datum, Leistungen, Steuer, Zahlungsziel und Kontodaten";
const PAPER_ALWAYS = "Projekt, Inhalt und Fotos";

const DEFINITIONS = {
  invitation: {
    name: "Einladung zu einem Projekt",
    group: "customer",
    when: "Wenn Sie jemanden ohne Konto einladen.",
    subject: "Einladung zum Projekt „{{projekt.name}}“",
    body: `Hallo {{empfaenger.name}},

{{absender.name}} hat Sie zum Projekt „{{projekt.name}}“ eingeladen.

Ihre Rechte: {{rechte}}.`,
    placeholders: { ...RECIPIENT, ...SENDER, ...PROJECT, ...RIGHTS },
    always: "Der Knopf „Einladung annehmen“ und wie das Anmelden geht",
  },
  added: {
    name: "Zu einem Projekt hinzugefügt",
    group: "customer",
    when: "Wenn Sie jemanden mit Konto hinzufügen.",
    subject: "Sie wurden zum Projekt „{{projekt.name}}“ hinzugefügt",
    body: `Hallo {{empfaenger.name}},

{{absender.name}} hat Sie zum Projekt „{{projekt.name}}“ hinzugefügt.

Ihre Rechte: {{rechte}}.`,
    placeholders: { ...RECIPIENT, ...SENDER, ...PROJECT, ...RIGHTS },
    always: "Der Knopf „Projekt öffnen“ und wie das Anmelden geht",
  },
  stepChange: {
    name: "Das Projekt geht weiter",
    group: "customer",
    when: "Wenn Sie den Kunden beim nächsten Schritt verständigen.",
    subject: "Ihr Projekt geht weiter: {{schritt.name}}",
    body: `Hallo {{kunde.name}},

{{schritt.satz}}

Müssen Sie etwas tun? {{schritt.aufgabe}}`,
    placeholders: {
      ...CUSTOMER,
      "schritt.name": { label: "Schritt", sample: "Montage" },
      "schritt.satz": {
        label: "Satz zum Schritt",
        sample:
          "Ihr Projekt ist jetzt beim Schritt „Montage“: Wir bauen Ihre Anlage auf.",
      },
      "schritt.aufgabe": {
        label: "Was der Kunde tut",
        sample: "Nein, wir melden uns.",
      },
    },
    always: "Der Knopf „Zur Anfrage“ und wie das Anmelden geht",
  },
  offer: {
    name: "Angebot",
    group: "customer",
    when: "Wenn Sie ein Angebot oder einen Richtwert senden.",
    subject: "Ihr {{angebot.art}} {{angebot.nummer}} von {{firma.name}}",
    body: `Hallo,

{{angebot.stand}}`,
    placeholders: {
      "angebot.art": { label: "Angebot oder Richtwert", sample: "Angebot" },
      "angebot.nummer": OFFER["angebot.nummer"],
      "angebot.titel": OFFER["angebot.titel"],
      "angebot.gueltig": OFFER["angebot.gueltig"],
      "angebot.stand": {
        label: "Satz zum Stand",
        sample:
          "Ihr Angebot ist fertig. Sie können es jederzeit ansehen und als PDF speichern.",
      },
    },
    always:
      "Nummer, Gültigkeit, bei einem Richtwert der Hinweis darauf, und der Knopf „Angebot ansehen“",
  },
  appointmentBooked: appointment(
    "Montagetermin bestätigt",
    "Wenn ein Termin fix eingeplant ist.",
    "Ihr Montagetermin ist bestätigt – {{termin.tage}}",
    `Guten Tag,

Vielen Dank! Ihr Montagetermin ist fix eingeplant. Hier finden Sie alle Details auf einen Blick.`
  ),
  appointmentRescheduled: appointment(
    "Montagetermin geändert",
    "Wenn Sie einen Termin verschieben.",
    "Ihr Montagetermin wurde geändert – {{termin.tage}}",
    `Guten Tag,

Ihr Montagetermin wurde verschoben. Hier sind der neue Termin und alle Details.`
  ),
  appointmentCancelled: {
    ...appointment(
      "Montagetermin abgesagt",
      "Wenn Sie einen Termin absagen.",
      "Ihr Montagetermin wurde abgesagt – {{termin.tage}}",
      `Guten Tag,

Der Montagetermin an diesen Tagen findet nicht statt. Haben Sie Fragen dazu oder möchten Sie einen neuen Termin, antworten Sie einfach auf diese E-Mail.`
    ),
    always: "Die abgesagten Tage",
  },
  appointmentReserved: appointment(
    "Montagetermin reserviert",
    "Wenn Sie Tage für einen Kunden freihalten.",
    "Ihr Montagetermin ist reserviert bis {{termin.bis}}",
    `Guten Tag,

Wir halten diese Tage bis einschließlich {{termin.bis}} für Sie frei. Fix wird der Termin mit Ihrem Auftrag. Danach können die Tage wieder vergeben werden.`,
    { ...APPOINTMENT, ...UNTIL }
  ),
  appointmentReminder: appointment(
    "Reservierung läuft bald ab",
    "Kurz bevor eine Reservierung endet.",
    "Ihr reservierter Montagetermin: noch bis {{termin.bis}}",
    `Guten Tag,

Ihr Montagetermin ist noch bis einschließlich {{termin.bis}} für Sie reserviert. Möchten Sie ihn behalten, geben Sie uns bitte bis dahin den Auftrag.`,
    { ...APPOINTMENT, ...UNTIL }
  ),
  appointmentExpired: {
    ...appointment(
      "Reservierung abgelaufen",
      "Wenn eine Reservierung ohne Auftrag endet.",
      "Ihr reservierter Montagetermin ist abgelaufen – {{termin.tage}}",
      `Guten Tag,

Die Reservierung für diese Tage ist abgelaufen, sie können wieder vergeben werden. Möchten Sie weiterhin eine Montage, finden wir gern einen neuen Termin für Sie.`
    ),
    always: "Die Tage, um die es geht",
  },
  appointmentTeam: {
    name: "Montageauftrag",
    group: "team",
    when: "Bei jeder Änderung an einem Termin, ans Montageteam.",
    subject: "{{termin.art}}: {{kunde.name}}, {{termin.tage}}",
    body: "{{termin.satz}}",
    placeholders: {
      "termin.art": {
        label: "Was passiert ist",
        sample: "Neuer Montageauftrag",
      },
      "termin.satz": {
        label: "Satz dazu",
        sample: "Bitte sagen Sie im Montagekalender zu oder ab.",
      },
      ...APPOINTMENT,
    },
    always: "Tage, Kunde, Adresse, Aufgaben und der Knopf zum Montagekalender",
  },
  signedPaper: {
    name: "Unterschriebene Unterlage",
    group: "customer",
    when: "Wenn etwas am Bildschirm unterschrieben ist. Geht auch an Ihr Büro.",
    subject: "Unterschrieben: {{unterlage.name}}",
    body: `Guten Tag,

anbei finden Sie „{{unterlage.name}}“ zum Projekt „{{projekt.name}}“.

Unterschrieben von {{unterschrift.namen}} am {{unterschrift.zeit}}. Bitte heben Sie es gut auf.`,
    placeholders: SIGNED,
    always: "Das PDF mit den Unterschriften und der Knopf „Zur Anfrage“",
  },
  invoiceMail: {
    name: "Rechnung",
    group: "customer",
    when: "Wenn Sie eine freigegebene Rechnung verschicken.",
    subject: "Rechnung {{rechnung.nummer}}: {{rechnung.titel}}",
    body: `Guten Tag,

anbei finden Sie unsere Rechnung {{rechnung.nummer}} für „{{rechnung.titel}}“.

Vielen Dank für Ihren Auftrag. Bei Fragen antworten Sie einfach auf diese E-Mail.`,
    placeholders: LETTER,
    always: LETTER_ALWAYS,
  },
  paymentReminder: {
    name: "Zahlungserinnerung",
    group: "customer",
    when: "Wenn Sie an eine offene Rechnung erinnern.",
    subject: "Erinnerung: Rechnung {{rechnung.nummer}}",
    body: `Guten Tag,

vielleicht ist es übersehen worden: Unsere Rechnung {{rechnung.nummer}} vom {{rechnung.datum}} ist noch offen.

Bitte überweisen Sie {{zahlung.betrag}} bis {{zahlung.bis}}. Falls Sie schon bezahlt haben, ist diese E-Mail hinfällig. Vielen Dank!`,
    placeholders: LETTER,
    always: LETTER_ALWAYS,
  },
  firstDunning: {
    name: "1. Mahnung",
    group: "customer",
    when: "Wenn auch nach der Erinnerung nichts gekommen ist.",
    subject: "1. Mahnung: Rechnung {{rechnung.nummer}}",
    body: `Guten Tag,

unsere Rechnung {{rechnung.nummer}} vom {{rechnung.datum}} ist trotz Erinnerung noch nicht bezahlt.

Bitte überweisen Sie {{zahlung.betrag}} bis {{zahlung.bis}}. Falls etwas nicht stimmt, melden Sie sich bitte bei uns.`,
    placeholders: LETTER,
    always: LETTER_ALWAYS,
  },
  secondDunning: {
    name: "2. Mahnung",
    group: "customer",
    when: "Wenn auch nach der 1. Mahnung nichts gekommen ist.",
    subject: "2. und letzte Mahnung: Rechnung {{rechnung.nummer}}",
    body: `Guten Tag,

unsere Rechnung {{rechnung.nummer}} vom {{rechnung.datum}} ist noch immer nicht bezahlt.

Bitte überweisen Sie {{zahlung.betrag}} spätestens bis {{zahlung.bis}}. Danach müssen wir weitere Schritte prüfen. Falls Sie nicht alles auf einmal zahlen können, melden Sie sich bitte vorher bei uns.`,
    placeholders: LETTER,
    always: LETTER_ALWAYS,
  },
  stepAssignment: {
    name: "Einem Schritt zugewiesen",
    group: "team",
    when: "Wenn Sie jemanden einem Schritt zuweisen.",
    subject:
      "Sie wurden dem Schritt „{{schritt.name}}“ zugewiesen (Projekt „{{projekt.name}}“)",
    body: `Hallo {{empfaenger.name}},

{{absender.name}} hat Sie dem Schritt „{{schritt.name}}“ im Projekt „{{projekt.name}}“ zugewiesen.

Ihre Rechte: {{rechte}}.`,
    placeholders: {
      ...RECIPIENT,
      ...SENDER,
      "schritt.name": { label: "Schritt", sample: "Montage" },
      ...PROJECT,
      ...RIGHTS,
    },
    always: "Der Knopf zum Schritt und wie das Anmelden geht",
  },
  stepReminder: {
    name: "Erinnerung an Aufgaben",
    group: "team",
    when: "Einmal am Tag, solange etwas fällig ist.",
    subject: "{{aufgaben.stand}}",
    body: `Hallo {{empfaenger.name}},

das steht bei Ihnen an:

{{aufgaben.liste}}`,
    placeholders: {
      ...RECIPIENT,
      "aufgaben.stand": {
        label: "Wie viele",
        sample: "1 Schritt zu erledigen",
      },
      "aufgaben.liste": {
        label: "Liste der Aufgaben",
        sample:
          "Montage (Dach Muster)\nFällig am 01.03.2027\nhttps://example.com/schritt",
      },
    },
    required: ["aufgaben.liste"],
    always: "Der Knopf „Meine Aufgaben ansehen“ und warum die E-Mail kommt",
  },
  message: {
    name: "Neue Nachricht",
    group: "team",
    when: "Wenn jemand in einem Chat schreibt.",
    subject: "Neue Nachricht {{ort}} (Projekt „{{projekt.name}}“)",
    body: `Hallo,

{{absender.name}} hat {{ort}} im Projekt „{{projekt.name}}“ geschrieben:

{{nachricht}}`,
    placeholders: {
      "absender.name": { label: "Wer schreibt", sample: "Max Muster" },
      ort: { label: "Wo", sample: "im Schritt „Montage“" },
      ...PROJECT,
      nachricht: {
        label: "Die Nachricht",
        sample: "Das Material ist da.\nWir fangen morgen an.",
      },
    },
    required: ["nachricht"],
    always:
      "Der Knopf „Jetzt antworten“, ältere Nachrichten und warum die E-Mail kommt",
  },
  accessRequest: {
    name: "Antrag auf Zugriff",
    group: "office",
    when: "Wenn jemand bei einem Projekt mitarbeiten möchte.",
    subject: "Antrag auf Zugriff zum Projekt „{{projekt.name}}“",
    body: `Hallo,

{{person.name}} möchte im Projekt „{{projekt.name}}“ mitarbeiten und beantragt Zugriff.

{{nachricht}}`,
    placeholders: {
      "person.name": {
        label: "Wer fragt",
        sample: "Anna Berger (anna@example.com)",
      },
      ...PROJECT,
      nachricht: {
        label: "Nachricht dazu",
        sample: "Nachricht: „Ich mache die Elektrik.“",
      },
    },
    required: ["person.name"],
    always: "Der Knopf „Antrag ansehen“ und was er bewirkt",
  },
  offerAnswer: {
    name: "Antwort auf ein Angebot",
    group: "office",
    when: "Wenn ein Kunde im Dashboard annimmt oder ablehnt.",
    subject: "Angebot {{angebot.nummer}} {{antwort}}: {{projekt.name}}",
    body: `Hallo,

Das Angebot {{angebot.nummer}}, Fassung {{angebot.fassung}}, wurde im Dashboard {{antwort}}.

{{weiter}}`,
    placeholders: {
      "angebot.nummer": OFFER["angebot.nummer"],
      "angebot.fassung": { label: "Fassung", sample: "1" },
      antwort: { label: "Angenommen oder abgelehnt", sample: "angenommen" },
      ...PROJECT,
      ...CUSTOMER,
      weiter: {
        label: "Nächster Schritt",
        sample: "Nächster Schritt: weiter zu „Auftragsannahme“.",
      },
    },
    required: ["antwort"],
    always: "Projekt, Name, Grund und der Knopf „Angebot öffnen“",
  },
  weeklyCheck: {
    name: "Prüfliste",
    group: "office",
    when: "Einmal in der Woche, solange etwas offen ist.",
    subject: "Prüfliste: {{pruefliste.anzahl}} offen",
    body: `Hallo,

das ist liegen geblieben:

{{pruefliste.punkte}}

Bei jedem Punkt steht, wo er sich erledigen lässt. Sie können ihn auch abhaken oder bis zu einem Tag ausblenden.`,
    placeholders: {
      "pruefliste.anzahl": { label: "Wie viele", sample: "2 Punkte" },
      "pruefliste.punkte": {
        label: "Liste der Punkte",
        sample: "Lange nichts passiert: 2",
      },
    },
    required: ["pruefliste.punkte"],
    always: "Der Knopf „Prüfliste öffnen“ und warum die E-Mail kommt",
  },
  failureReport: {
    name: "Fehlerbericht",
    group: "office",
    when: "Höchstens einmal am Tag, wenn im Hintergrund etwas nicht geklappt hat.",
    subject: "Fehlerbericht: {{fehler.anzahl}}",
    body: `Hallo,

im Hintergrund hat etwas nicht geklappt:

{{fehler.liste}}

Bitte prüfen, ob jemand eine wichtige E-Mail nicht bekommen hat.`,
    placeholders: {
      "fehler.anzahl": { label: "Wie viele", sample: "1 Problem" },
      "fehler.liste": {
        label: "Liste der Fehler",
        sample: "E-Mail aus dem Dashboard nicht verschickt: 1",
      },
    },
    required: ["fehler.liste"],
    always: "Warum die E-Mail kommt",
  },
  materialRequest: {
    name: "Preisanfrage",
    group: "dealer",
    when: "Steht in jeder neuen Preisanfrage. Dort können Sie es noch ändern.",
    subject: "Preisanfrage: {{material.anzahl}}",
    body: `wir bitten um Ihren besten Preis und die Lieferzeit für folgendes Material:

{{material.liste}}

Bitte nennen Sie uns die Nettopreise je Einheit und wie lange sie gelten.`,
    placeholders: {
      "material.anzahl": { label: "Wie viele", sample: "2 Positionen" },
      "material.liste": {
        label: "Liste des Materials",
        sample: "1. Modul Muster: 20 Stück\n2. Kabel Muster: 50 m",
      },
    },
    required: ["material.liste"],
    always: "Der Lieferort, wenn einer eingetragen ist",
  },
  offerIntro: paper(
    "Angebot: Einleitung",
    "Steht in jedem neuen Angebot. Dort können Sie es noch ändern.",
    {
      ...CUSTOMER,
      "angebot.titel": OFFER["angebot.titel"],
      "angebot.gueltig": OFFER["angebot.gueltig"],
    },
    OFFER_ALWAYS,
    `Guten Tag,
vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen die folgenden Leistungen an:`
  ),
  offerClosing: paper(
    "Angebot: Schluss",
    "Unter den Leistungen und Bedingungen.",
    OFFER,
    OFFER_ALWAYS
  ),
  offerFootnote: paper(
    "Angebot: Fußnote",
    "Klein am Ende.",
    OFFER,
    OFFER_ALWAYS
  ),
  invoiceIntro: paper(
    "Rechnung: Einleitung",
    "Steht in jeder neuen Rechnung. Dort können Sie es noch ändern.",
    { ...CUSTOMER, "rechnung.titel": INVOICE["rechnung.titel"] },
    INVOICE_ALWAYS
  ),
  invoiceClosing: paper(
    "Rechnung: Schluss",
    "Unter Betrag und Kontodaten, außer bei einem Storno.",
    INVOICE,
    INVOICE_ALWAYS
  ),
  invoiceFootnote: paper(
    "Rechnung: Fußnote",
    "Klein am Ende.",
    INVOICE,
    INVOICE_ALWAYS
  ),
  paperIntro: paper(
    "Protokolle und Unterlagen: Einleitung",
    "Unter der Überschrift.",
    PAPER,
    PAPER_ALWAYS
  ),
  paperClosing: paper(
    "Protokolle und Unterlagen: Schluss",
    "Unter dem Inhalt.",
    PAPER,
    PAPER_ALWAYS
  ),
  paperFootnote: paper(
    "Protokolle und Unterlagen: Fußnote",
    "Klein am Ende.",
    PAPER,
    PAPER_ALWAYS
  ),
  acceptanceStatement: paper(
    "Abnahmeprotokoll: Erklärung",
    "Über den Unterschriften.",
    { ...PROJECT, ...CUSTOMER },
    "Ergebnis, Mängel, Namen, Ort und Zeit",
    "Beide Seiten haben die Arbeit gemeinsam angesehen. Was oben steht, stimmt so."
  ),
  extraStatement: paper(
    "Zusatzleistung: Erklärung",
    "Über der Unterschrift des Kunden.",
    { ...PROJECT, ...CUSTOMER },
    "Was gemacht wurde, Name, Ort und Zeit",
    "Ich bestätige, dass diese Arbeit so gemacht wurde."
  ),
  handoverIntro: paper(
    "Abschlussmappe: Einleitung",
    "Über der Liste der Unterlagen.",
    { ...PROJECT, ...CUSTOMER },
    "Die Liste der Unterlagen",
    "Diese Mappe enthält die Unterlagen zu Ihrer Anlage. Die Dateien finden Sie nach der Anmeldung in Ihrer Anfrage unter „Unterlagen“."
  ),
} as const satisfies Record<string, TextDefinition>;

export type TextKey = keyof typeof DEFINITIONS;
export const TEXT_KEYS = Object.keys(DEFINITIONS) as TextKey[];
export const textDefinition = (key: TextKey): TextDefinition =>
  DEFINITIONS[key];
export const isTextKey = (value: unknown): value is TextKey =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(DEFINITIONS, value);

export interface TextWords {
  subject: string;
  body: string;
}

/** Only texts that are not as in the program. */
export interface TextSetup {
  texts: Partial<Record<TextKey, TextWords>>;
}

export const TEXT_LIMITS = { subject: 200, body: 5000 } as const;

export const standardWords = (key: TextKey): TextWords => ({
  subject: textDefinition(key).subject ?? "",
  body: textDefinition(key).body,
});

export const wordsOf = (setup: TextSetup, key: TextKey): TextWords =>
  setup.texts[key] ?? standardWords(key);

/** Everything that can be put into this text. */
export const placeholdersOf = (key: TextKey): Record<string, Placeholder> => ({
  ...textDefinition(key).placeholders,
  ...COMMON_PLACEHOLDERS,
});

const tidy = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";

const isStandard = (key: TextKey, { subject, body }: TextWords): boolean => {
  const standard = standardWords(key);
  return standard.subject === subject && standard.body === body;
};

/** What is wrong with a text; by „subject“ and „body“. */
export function textErrors(
  key: TextKey,
  { subject, body }: TextWords
): Partial<Record<keyof TextWords, string>> {
  const definition = textDefinition(key);
  const known = placeholdersOf(key);
  const errors: Partial<Record<keyof TextWords, string>> = {};
  const check = (field: keyof TextWords, text: string) => {
    const unknown = [
      ...placeholdersIn(text)
        .filter((name) => !Object.prototype.hasOwnProperty.call(known, name))
        .map((name) => `{{${name}}}`),
      ...brokenPlaceholders(text),
    ];
    if (unknown.length) {
      errors[field] = `Diesen Platzhalter gibt es hier nicht: ${unknown[0]}`;
    } else if (text.length > TEXT_LIMITS[field]) {
      errors[field] = `Bitte höchstens ${TEXT_LIMITS[field]} Zeichen.`;
    }
  };
  check("subject", subject);
  check("body", body);
  if (definition.subject !== null && !subject) {
    errors.subject = "Bitte einen Betreff eintragen.";
  }
  // On paper a part may stay empty.
  if (definition.group !== "papers" && !body) {
    errors.body = "Bitte einen Text eintragen.";
  }
  const missing = (definition.required ?? []).find(
    (name) => !placeholdersIn(body).includes(name)
  );
  if (body && missing && !errors.body) {
    errors.body = `Das muss im Text bleiben: ${known[missing].label}.`;
  }
  return errors;
}

export function readTextSetup(stored: unknown): TextSetup {
  const all = isObject(stored) && isObject(stored.texts) ? stored.texts : {};
  const texts: TextSetup["texts"] = {};
  for (const key of TEXT_KEYS) {
    const entry = all[key];
    if (!isObject(entry)) continue;
    const words = { subject: tidy(entry.subject), body: tidy(entry.body) };
    // A text that no longer fits must not go out: then that of the program.
    if (
      !isStandard(key, words) &&
      !Object.keys(textErrors(key, words)).length
    ) {
      texts[key] = words;
    }
  }
  return { texts };
}

/** Errors by „<text>.subject“ and „<text>.body“. */
export function parseTextSetup(
  body: unknown
): { value: TextSetup } | { errors: Record<string, string> } {
  const all = isObject(body) && isObject(body.texts) ? body.texts : null;
  if (!all) return { errors: { texts: "Bitte die Eingaben prüfen." } };
  const errors: Record<string, string> = {};
  const texts: TextSetup["texts"] = {};
  for (const [key, entry] of Object.entries(all)) {
    if (!isTextKey(key) || !isObject(entry)) {
      errors.texts = "Einen Text gibt es nicht mehr. Bitte neu laden.";
      continue;
    }
    const words = {
      subject:
        textDefinition(key).subject === null
          ? ""
          : tidy(entry.subject).replace(/\s+/g, " "),
      body: tidy(entry.body),
    };
    for (const [field, message] of Object.entries(textErrors(key, words))) {
      errors[`${key}.${field}`] = message;
    }
    if (!isStandard(key, words)) texts[key] = words;
  }
  return Object.keys(errors).length ? { errors } : { value: { texts } };
}

export function textChanges(
  before: TextSetup,
  after: TextSetup
): NamedChange[] {
  return TEXT_KEYS.flatMap((key) => {
    const [was, is] = [wordsOf(before, key), wordsOf(after, key)];
    const { name } = textDefinition(key);
    return [
      ...(was.subject === is.subject
        ? []
        : [
            { key: `${name}: Betreff`, before: was.subject, after: is.subject },
          ]),
      ...(was.body === is.body
        ? []
        : [{ key: name, before: was.body || null, after: is.body || null }]),
    ];
  });
}

/** Example values, for the preview. */
export const sampleValues = (key: TextKey): Record<string, string> =>
  Object.fromEntries(
    Object.entries(placeholdersOf(key)).map(([name, { sample }]) => [
      name,
      sample,
    ])
  );

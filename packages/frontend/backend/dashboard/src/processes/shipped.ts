/**
 * Processes to begin with: one from the questionnaire to the handover for
 * each service, and three small ones. Somebody takes one over as a draft,
 * switched off, and nothing that reaches customers is confirmed in it. Pure.
 *
 * Steps and texts for customers stay German, like the shipped Vorlagen.
 */
import type { EventName } from "../platform/eventNames";
import type { Block, ProcessAction } from "./blocks";
import { newProcess, type Process } from "./process";

const action = (id: string, what: ProcessAction): Block => ({
  id,
  kind: "action",
  action: what,
});
const task = (id: string, title: string, note = "", days = 3): Block =>
  action(id, { kind: "taskFor", title, note, personId: "", days });
const toCustomer = (id: string, subject: string, body: string): Block =>
  action(id, {
    kind: "mail",
    to: "customer",
    personId: "",
    subject,
    body,
    confirmed: false,
  });
const waitFor = (
  id: string,
  events: EventName[],
  days: number,
  blocks: Block[] = []
): Block => ({
  id,
  kind: "wait",
  until: { kind: "event", events },
  late: { days, blocks },
});
const waitForRequests = (
  id: string,
  days: number,
  blocks: Block[] = []
): Block => ({
  id,
  kind: "wait",
  until: { kind: "requests" },
  late: { days, blocks },
});
const end = (id: string, note: string): Block => ({ id, kind: "end", note });

const GREETING = "Guten Tag {{kunde.name}},";
const REGARDS = "Freundliche Grüße\n{{firma.name}}";
const letter = (...lines: string[]) =>
  [GREETING, ...lines, REGARDS].join("\n\n");

const serviceBlocks = (): Block[] => [
  {
    id: "fehlt-etwas",
    kind: "branch",
    paths: [
      {
        id: "ja",
        conditions: [{ kind: "missing", is: true }],
        blocks: [
          action("anfordern", {
            kind: "requestMissing",
            to: "customer",
            days: 7,
            confirmed: false,
          }),
          waitForRequests("warten-auf-kunde", 8, [
            task(
              "nachfragen",
              "Beim Kunden anrufen: Es fehlen noch Angaben",
              "Was fehlt, steht im Projekt bei „Angefordert“."
            ),
            waitForRequests("noch-einmal-warten", 14),
          ]),
        ],
      },
    ],
    otherwise: [],
  },
  task(
    "besichtigung",
    "Besichtigung ausmachen, falls nötig",
    "Sonst die Aufgabe einfach abhaken."
  ),
  action("angebot", { kind: "offerDraft" }),
  {
    id: "freigabe",
    kind: "approval",
    text: "Der Entwurf für das Angebot liegt bereit. Bitte prüfen, freigeben und senden. Ist das erledigt?",
    to: "office",
    personId: "",
    days: 14,
    no: [task("klaeren", "Anfrage klären: Es wurde kein Angebot gesendet")],
  },
  waitFor("warten-auf-antwort", ["offerAccepted", "offerDeclined"], 10, [
    toCustomer(
      "nachfassen",
      "Haben Sie noch Fragen zu unserem Angebot?",
      letter(
        "vor einigen Tagen haben wir Ihnen unser Angebot gesendet. Gibt es noch Fragen, oder sollen wir etwas ändern? Antworten Sie einfach auf diese E-Mail."
      )
    ),
    waitFor("warten-nach-nachfassen", ["offerAccepted", "offerDeclined"], 10, [
      task("anrufen", "Beim Kunden anrufen: Angebot ist noch offen"),
      waitFor("letztes-warten", ["offerAccepted", "offerDeclined"], 30),
    ]),
  ]),
  {
    id: "auftrag",
    kind: "branch",
    paths: [
      {
        id: "nein",
        conditions: [{ kind: "happened", is: false, event: "offerAccepted" }],
        blocks: [end("kein-auftrag", "Es ist kein Auftrag geworden.")],
      },
    ],
    otherwise: [],
  },
  action("termin", {
    kind: "askDay",
    title: "Welcher Tag passt für die Montage?",
    hint: "Bitte wählen Sie einen Tag. Wir bestätigen ihn dann.",
    count: 3,
    from: 14,
    days: 7,
    reserves: true,
    confirmed: false,
  }),
  waitFor("warten-auf-termin", ["bookingCreated"], 10, [
    task("termin-klaeren", "Montagetermin mit dem Kunden ausmachen"),
    waitFor("termin-noch-offen", ["bookingCreated"], 60),
  ]),
  {
    id: "nach-der-montage",
    kind: "wait",
    until: {
      kind: "date",
      of: "booking",
      fieldId: "",
      day: "",
      offset: 1,
    },
    late: { days: 120, blocks: [] },
  },
  task(
    "uebergabe",
    "Übergabe machen: Fotos, Unterlagen und Abnahme",
    "Danach das Projekt abschließen."
  ),
];

const draft = (
  id: string,
  name: string,
  note: string,
  more: Partial<Process>
): Process => ({
  ...newProcess(id),
  name,
  note,
  isDraft: true,
  origin: id,
  ...more,
});

/** One for a service of the company, whatever it is. */
export const processForService = ({
  key,
  name,
}: {
  key: string;
  name: string;
}): Process =>
  draft(
    `leistung-${key}`.slice(0, 40),
    `${name}: vom Fragebogen bis zur Übergabe`.slice(0, 80),
    "Fordert Fehlendes an, bereitet das Angebot vor, fasst nach, fragt nach einem Termin und erinnert an die Übergabe.",
    {
      trigger: { kind: "event", event: "submitCreated" },
      conditions: [{ kind: "service", is: true, service: key }],
      blocks: serviceBlocks(),
    }
  );

export const SMALL_PROCESSES: readonly Process[] = [
  draft(
    "kunde-meldet-sich-nicht",
    "Kunde meldet sich nicht",
    "Wurde etwas angefordert und es kommt nichts, erinnert der Ablauf freundlich und legt danach eine Aufgabe an.",
    {
      trigger: { kind: "event", event: "requestCreated" },
      blocks: [
        waitForRequests("warten", 5, [
          toCustomer(
            "erinnern",
            "Wir brauchen noch etwas von Ihnen",
            letter(
              "für Ihr Projekt „{{projekt.name}}“ fehlt uns noch etwas. Was genau, sehen Sie in Ihrem Projekt. Dort können Sie es auch gleich hochladen oder beantworten.",
              "Geht etwas nicht? Antworten Sie einfach auf diese E-Mail."
            )
          ),
          waitForRequests("noch-einmal", 5, [
            task("anrufen", "Beim Kunden anrufen: Er meldet sich nicht"),
          ]),
        ]),
      ],
    }
  ),
  draft(
    "angebot-laeuft-ab",
    "Angebot läuft ab",
    "Erinnert den Kunden an ein offenes Angebot, bevor es abläuft, und sagt danach dem Büro Bescheid.",
    {
      trigger: { kind: "event", event: "offerSent" },
      blocks: [
        waitFor("warten", ["offerAccepted", "offerDeclined"], 20, [
          toCustomer(
            "erinnern",
            "Unser Angebot gilt nicht mehr lange",
            letter(
              "unser Angebot für „{{projekt.name}}“ ist noch offen und gilt nur mehr kurze Zeit. Sie können es in Ihrem Projekt ansehen und annehmen.",
              "Passt etwas nicht, oder brauchen Sie mehr Zeit? Antworten Sie einfach auf diese E-Mail."
            )
          ),
          waitFor("noch-einmal", ["offerAccepted", "offerDeclined"], 7, [
            action("buero", {
              kind: "notify",
              to: "office",
              personId: "",
              text: "Das Angebot für „{{projekt.name}}“ ist noch immer offen.",
            }),
          ]),
        ]),
      ],
    }
  ),
  draft(
    "um-bewertung-bitten",
    "Nach der Montage um Bewertung bitten",
    "Einige Tage nach dem Abschluss bekommt der Kunde eine kurze E-Mail. Den Link zur Bewertung tragen Sie selbst ein.",
    {
      trigger: { kind: "event", event: "projectClosed" },
      blocks: [
        {
          id: "einige-tage",
          kind: "wait",
          until: { kind: "duration", amount: 5, unit: "days" },
          late: null,
        },
        toCustomer(
          "bitten",
          "Waren Sie zufrieden?",
          letter(
            "Ihr Projekt „{{projekt.name}}“ ist fertig. Danke für Ihr Vertrauen!",
            "Wir freuen uns über eine kurze Bewertung. Und war etwas nicht in Ordnung, antworten Sie bitte einfach auf diese E-Mail, dann kümmern wir uns darum."
          )
        ),
      ],
    }
  ),
];

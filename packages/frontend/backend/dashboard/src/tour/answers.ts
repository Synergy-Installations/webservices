/**
 * Answers of the assistant that are stored, for the „Rundgang“: where the
 * assistant is off, a limit is reached or somebody wants to go round for
 * nothing. They look like real ones and say above them that they are not.
 * Everything in them is invented, and their cards never lead anywhere. Pure.
 */
import type { AssistantEvent } from "../assistant/events";
import type {
  AssistantProposal,
  ProposalDraft,
  ProposalMeaning,
} from "../assistant/proposals";
import { asWritten, type Translate } from "../language/translate";
import type { DiagramRow } from "../processes/diagram";

interface SavedCard {
  title: string;
  lines: readonly {
    label: string;
    /** Several: one below the other. */
    value: string | readonly string[];
    /** The person may change it, as on a real card. */
    edit?: "text" | "longText";
  }[];
  diagram?: readonly DiagramRow[];
  meaning?: ProposalMeaning;
  verb?: string;
}

interface SavedAnswer {
  /** „Liest die Schritte …“ */
  status: string;
  /** Paragraphs of the answer. */
  text: readonly string[];
  card?: SavedCard;
}

export const SAVED_ANSWERS = {
  next: {
    status: "Liest die Schritte …",
    text: [
      "Gerade läuft die Montage. Das Gerüst steht schon.",
      "Offen sind noch zwei Aufgaben: Paneele montieren und Wechselrichter anschließen. Danach kommt die Übergabe.",
    ],
  },
  task: {
    status: "Bereitet die Aufgabe vor …",
    text: ["Ich habe die Aufgabe vorbereitet. Passt das so?"],
    card: {
      title: "Aufgabe anlegen",
      lines: [
        { label: "Schritt", value: "Montage" },
        { label: "Aufgabe", value: "Zählerkasten beschriften", edit: "text" },
      ],
    },
  },
  request: {
    status: "Stellt zusammen, was fehlt …",
    text: ["Das Foto fehlt noch. So würde ich die Kundin darum bitten:"],
    card: {
      title: "Beim Kunden anfordern",
      lines: [
        { label: "Was", value: "Foto vom Zählerkasten", edit: "text" },
        {
          label: "Hinweis",
          value:
            "Bitte mit offener Tür fotografieren, sodass alle Schalter zu sehen sind.",
          edit: "longText",
        },
        { label: "Frist", value: "In einer Woche" },
      ],
    },
  },
  appointment: {
    status: "Sucht freie Tage …",
    text: [
      "Nächste Woche ist das Montageteam Nord am Dienstag und Mittwoch frei. Das reicht für diese Anlage.",
    ],
    card: {
      title: "Montagetermin planen",
      lines: [
        { label: "Montageteam", value: "Montageteam Nord" },
        { label: "Tage", value: "Dienstag und Mittwoch nächster Woche" },
      ],
      verb: "Termin planen",
      meaning: {
        what: "Der Termin steht danach im Kalender.",
        who: "Das Montageteam und der Kunde bekommen Bescheid.",
        undo: "Verschieben und absagen können Sie ihn jederzeit.",
      },
    },
  },
  message: {
    status: "Liest die Unterhaltung …",
    text: ["So könnte die Nachricht lauten:"],
    card: {
      title: "Nachricht schreiben",
      lines: [
        { label: "Unterhaltung", value: "Team" },
        {
          label: "Nachricht",
          value: "Hallo, das Gerüst steht. Ab morgen kann montiert werden.",
          edit: "longText",
        },
      ],
      verb: "Senden",
    },
  },
  offer: {
    status: "Liest die Angaben …",
    text: [
      "Ich habe die Positionen aus den Angaben zusammengestellt. Die Preise kommen aus Ihrer Liste; bitte sehen Sie sie vor der Freigabe durch.",
    ],
    card: {
      title: "Angebot vorbereiten",
      lines: [
        { label: "Position 1", value: "Paneele mit Unterkonstruktion" },
        { label: "Position 2", value: "Wechselrichter mit Anschluss" },
        { label: "Position 3", value: "Montage und Inbetriebnahme" },
      ],
      verb: "Entwurf speichern",
      meaning: {
        what: "Das Angebot liegt danach als Entwurf im Projekt.",
        who: "Der Kunde sieht davon noch nichts.",
        undo: "Einen Entwurf können Sie ändern und löschen.",
      },
    },
  },
  service: {
    status: "Liest die Leistungen …",
    text: [
      "Ich habe die Leistung aufgeschrieben. Sie bleibt ausgeschaltet, bis Sie sie geprüft haben.",
    ],
    card: {
      title: "Neue Leistung: Wallbox",
      lines: [
        {
          label: "Das brauchen Sie vom Kunden",
          value: ["Foto vom Zählerkasten", "Länge der Leitung in Metern"],
        },
        {
          label: "Schritte",
          value: [
            "Anfrage prüfen",
            "Angebot",
            "Montage",
            "Prüfung und Übergabe",
          ],
        },
      ],
      verb: "Speichern",
      meaning: {
        what: "Die Leistung steht danach in den Einstellungen.",
        who: "Betroffen sind nur neue Anfragen, und erst, wenn Sie sie einschalten.",
        undo: "Zurückstellen können Sie es unter „Verlauf“.",
      },
    },
  },
  questionnaire: {
    status: "Baut den Fragebogen …",
    text: [
      "Mit diesen Fragen wissen Sie genug für ein erstes Angebot. Sie können danach alles ändern.",
    ],
    card: {
      title: "Neuer Fragebogen: Wallbox",
      lines: [
        {
          label: "Fragen",
          value: [
            "Wo soll die Wallbox hängen?",
            "Wie weit ist es bis zum Zählerkasten?",
            "Welches Auto laden Sie?",
            "Foto vom Zählerkasten",
            "Name und Telefonnummer",
          ],
        },
      ],
      verb: "Entwurf anlegen",
      meaning: {
        what: "Der Fragebogen liegt danach als Entwurf bereit.",
        who: "Auf Ihrer Website ist er erst zu sehen, wenn Sie ihn online stellen.",
        undo: "Einen Entwurf können Sie jederzeit löschen.",
      },
    },
  },
  process: {
    status: "Baut den Ablauf …",
    text: [
      "So läuft es ab. Vor dem Einschalten können Sie den Ablauf an einem echten Projekt durchspielen, ohne dass etwas hinausgeht.",
    ],
    card: {
      title: "Neuer Ablauf: Material bestellen",
      lines: [],
      diagram: [
        {
          depth: 0,
          kind: "start",
          text: "Wenn ein Angebot angenommen wird",
          detail: "",
        },
        {
          depth: 0,
          kind: "action",
          text: "Aufgabe anlegen: Material bestellen",
          detail: "",
        },
        { depth: 0, kind: "wait", text: "3 Tage warten", detail: "" },
        {
          depth: 0,
          kind: "action",
          text: "Dem Büro Bescheid geben: Ist das Material bestellt?",
          detail: "",
        },
      ],
      verb: "Speichern",
      meaning: {
        what: "Der Ablauf wird als Entwurf gespeichert und ist ausgeschaltet.",
        who: "Es geschieht noch nichts. Er läuft erst, wenn Sie ihn prüfen und einschalten.",
        undo: "Ändern und löschen können Sie ihn jederzeit.",
      },
    },
  },
  import: {
    status: "Liest die Liste …",
    text: [
      "Ich habe in der Liste 24 Zeilen gefunden. 21 sind neue Kunden, 2 gibt es schon, und bei einer Zeile fehlt der Name.",
      "Die beiden vorhandenen Kunden ergänze ich nur, die Zeile ohne Namen lasse ich aus.",
    ],
    card: {
      title: "Liste übernehmen: kunden-beispiel.xlsx",
      lines: [
        { label: "Neue Kunden", value: "21" },
        { label: "Ergänzt", value: "2" },
        { label: "Ausgelassen", value: "1 Zeile ohne Namen" },
      ],
      verb: "Übernehmen",
      meaning: {
        what: "Die Kunden stehen danach unter „Kontakte“.",
        who: "Niemand bekommt davon eine E-Mail.",
        undo: "Die ganze Übernahme lässt sich wieder zurücknehmen.",
      },
    },
  },
  week: {
    status: "Liest die Termine …",
    text: [
      "Am Dienstag und Mittwoch ist eine Montage in der Mustergasse. Am Donnerstag ist ein Tag frei.",
      "Außerdem ist eine Aufgabe fällig: Fotos vom fertigen Dach hochladen.",
    ],
  },
  hours: {
    status: "Bereitet die Stunden vor …",
    text: ["Soll ich das so eintragen?"],
    card: {
      title: "Stunden eintragen",
      lines: [
        { label: "Tag", value: "Heute" },
        { label: "Stunden", value: "6", edit: "text" },
        { label: "Tätigkeit", value: "Montage", edit: "text" },
      ],
      verb: "Eintragen",
    },
  },
  progress: {
    status: "Liest Ihr Projekt …",
    text: [
      "Ihr Angebot ist angenommen, und der Termin für die Montage steht fest. Als Nächstes kommt das Montageteam zu Ihnen.",
      "Sobald sich etwas ändert, sehen Sie es hier.",
    ],
  },
  missing: {
    status: "Sieht nach, was fehlt …",
    text: [
      "Es fehlt noch ein Foto von Ihrem Zählerkasten. Sie können es gleich hier mit der Büroklammer dazulegen, ich gebe es weiter.",
    ],
  },
  limits: {
    status: "Denkt nach …",
    text: [
      "Das mache ich nicht. Bankdaten ändern, bezahlen, unterschreiben oder die Firma schließen: Das können nur Sie selbst.",
      "Ich kann Ihnen aber zeigen, welche Rechnungen offen sind, und sage Ihnen, auf welcher Seite Sie die Bankdaten ändern.",
    ],
  },
} as const satisfies Record<string, SavedAnswer>;

export type SavedAnswerKey = keyof typeof SAVED_ANSWERS;

/** Nothing is there: a card of a stored answer must not reach anything. */
const NOWHERE: ProposalDraft["action"] = {
  method: "POST",
  path: `/api/dashboard/submits/${"0".repeat(24)}/practice`,
  body: {},
};

const cardOf = (
  { title, lines, diagram, meaning, verb }: SavedCard,
  id: string,
  t: Translate
): AssistantProposal => ({
  id,
  state: "open",
  title: t(title),
  lines: lines.map(({ label, value, edit }, index) => ({
    label: t(label),
    value: [value]
      .flat()
      .map((line) => t(line))
      .join("\n"),
    ...(edit ? { edit: { field: `line${index}`, type: edit } } : {}),
  })),
  ...(diagram
    ? { diagram: diagram.map((row) => ({ ...row, text: t(row.text) })) }
    : {}),
  ...(meaning
    ? {
        meaning: {
          what: t(meaning.what),
          who: t(meaning.who),
          undo: t(meaning.undo),
        },
      }
    : {}),
  ...(verb ? { verb: t(verb) } : {}),
  action: NOWHERE,
});

/** What the server would send for it. */
export function savedEvents(
  key: SavedAnswerKey,
  /** Of the card, in this conversation. */
  cardId: string,
  t: Translate = asWritten
): AssistantEvent[] {
  const { status, text, card }: SavedAnswer = SAVED_ANSWERS[key];
  return [
    { type: "status", text: t(status) },
    { type: "text", text: text.map((line) => t(line)).join("\n\n") },
    ...(card
      ? [{ type: "proposal" as const, proposal: cardOf(card, cardId, t) }]
      : []),
    { type: "done" },
  ];
}

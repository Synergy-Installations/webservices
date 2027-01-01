/**
 * The chapters of the „Rundgang“: what somebody is shown, and what they do
 * themselves. Pure, for the server and the browser. A new chapter is one
 * entry here. Its places are `data-tour="…"` on the pages; a test finds the
 * ones that are missing (ui/src/dashboard/tour/__tests__).
 */
import type { FeatureKey } from "../platform/features";
import type { TourSetup } from "./setup";
import type { SavedAnswerKey } from "./answers";

/** In which version somebody goes round. */
export type TourKind = "admin" | "office" | "crew" | "guest" | "customer";

export interface TourViewer {
  kind: TourKind;
  /** The assistant is switched on for this person. */
  hasAssistant: boolean;
  /** Does jobs for other companies. */
  hasJobs: boolean;
  canSeePrices: boolean;
  canManageOffers: boolean;
  canViewCalendar: boolean;
}

/**
 * The project of the tour. For the office it is the sample project, for
 * everybody else one of their own, in which the tour changes nothing.
 */
export interface TourProject {
  id: string;
  /** The current step, if the person may open it. */
  stepId: string | null;
  isSample: boolean;
}

/** When a step is done. Nobody has to press „Weiter“ for that. */
export type TourGoal =
  /** This page is open. `*`: whatever stands there. */
  | { by: "open"; page: string }
  /** The place was pressed. */
  | { by: "press" }
  /** One of these was saved (names of our mutations). */
  | { by: "save"; what: readonly string[] }
  /** The assistant has answered, and the card in the answer is decided. */
  | {
      by: "ask";
      /** Prepared; the person may change it. */
      question: string;
      answer: SavedAnswerKey;
      /** Never asks Claude: costs nothing, and nothing real is touched. */
      isAlwaysSaved?: true;
    };

export interface TourStep {
  key: string;
  title: string;
  /** What to do, in one to three short sentences. */
  text: string;
  /**
   * The page it happens on, for „Bring mich hin“. `{project}` and `{step}`
   * are filled in; without one of them the step is left out.
   */
  page?: string;
  /** Names of places; the first that can be seen is marked. */
  places?: readonly string[];
  goal: TourGoal;
  /** Only for somebody who has a project, though no address names it. */
  needsProject?: true;
  /** Happens in the window of the assistant, which is opened for it. */
  isInAssistant?: true;
  feature?: FeatureKey;
  allowed?: (viewer: TourViewer) => boolean;
}

export interface TourChapter {
  key: string;
  title: string;
  /** What it is about, for the list. */
  short: string;
  kinds: readonly TourKind[];
  feature?: FeatureKey;
  allowed?: (viewer: TourViewer) => boolean;
  /** For „Zeig mir diese Seite“. `*` at the end: everything below it. */
  pages: readonly string[];
  steps: readonly TourStep[];
}

const OFFICE: readonly TourKind[] = ["admin", "office"];
const OUTSIDE: readonly TourKind[] = ["crew", "guest"];
const PROJECT = "/dashboard/submits/{project}";
const SETTINGS = "/dashboard/einstellungen";
/** Where an entry of the menu is: on wide screens, under „Mehr“, or behind ☰. */
const inMenu = (key: string): readonly string[] => [
  `menu-${key}`,
  "menu-more",
  "menu-open",
];

/** Their own project, for everybody who is not the office. */
const ownProject = (text: string): TourStep => ({
  key: "project",
  title: "Ein Projekt öffnen",
  text,
  page: "/dashboard",
  places: ["submit-list"],
  needsProject: true,
  goal: { by: "open", page: "/dashboard/submits/*" },
});

const AGAIN: TourStep = {
  key: "help",
  title: "Hier finden Sie alles wieder",
  text: "Öffnen Sie oben rechts Ihr Menü und dann „Hilfe“. Dort stehen alle Kapitel, einzeln oder von vorn.",
  places: ["user-help", "user-menu"],
  goal: { by: "open", page: "/dashboard/hilfe*" },
};

const LIMITS: TourStep = {
  key: "ask",
  title: "Was er nicht tut",
  text: "Bankdaten ändern, bezahlen, unterschreiben und die Firma schließen: Das macht er nie. Und alles andere ändert er erst, wenn Sie auf der Karte bestätigen. Probieren Sie es aus.",
  isInAssistant: true,
  goal: {
    by: "ask",
    question: "Bezahle die offene Rechnung und ändere unsere Bankdaten.",
    answer: "limits",
    isAlwaysSaved: true,
  },
};

const PAST_CHATS: TourStep = {
  key: "past",
  title: "Gespräche bleiben",
  text: "Oben im Fenster ist eine kleine Uhr: „Frühere Gespräche“. Öffnen Sie sie. Dort finden, lesen und löschen Sie, was Sie gefragt haben. Wollen Sie etwas gezeigt bekommen, sagen Sie ihm: „Zeig mir, wie das geht.“",
  isInAssistant: true,
  places: ["assistant-past"],
  goal: { by: "press" },
  allowed: ({ hasAssistant }) => hasAssistant,
};

export const TOUR_CHAPTERS: readonly TourChapter[] = [
  {
    key: "overview",
    title: "Zurechtfinden",
    short: "Ein Projekt öffnen und eine Aufgabe abhaken",
    kinds: OFFICE,
    pages: ["/dashboard", "/dashboard/submits/*"],
    steps: [
      {
        key: "project",
        title: "Das Beispielprojekt",
        text: "Jedes Projekt ist eine eigene Mappe. Dieses hier ist erfunden: Sie können alles ausprobieren, es geht nichts hinaus. Öffnen Sie es.",
        page: "/dashboard",
        places: ["sample-project"],
        goal: { by: "open", page: PROJECT },
      },
      {
        key: "tabs",
        title: "Alles zu einem Projekt",
        text: "Hier oben stehen die Bereiche des Projekts. Öffnen Sie „Schritte“.",
        page: PROJECT,
        places: ["tab-steps"],
        goal: { by: "open", page: `${PROJECT}/steps` },
      },
      {
        key: "step",
        title: "Wo steht das Projekt?",
        text: "Jedes Projekt geht Schritt für Schritt voran. Öffnen Sie den Schritt, der gerade dran ist.",
        page: `${PROJECT}/steps`,
        places: ["current-step"],
        goal: { by: "open", page: `${PROJECT}/steps/*` },
      },
      {
        key: "task",
        title: "Eine Aufgabe abhaken",
        text: "Haken Sie eine Aufgabe ab. Alle, die mitarbeiten, sehen es gleich.",
        page: `${PROJECT}/steps/{step}/general`,
        places: ["step-tasks"],
        goal: { by: "save", what: ["changeTask", "addTask"] },
      },
    ],
  },
  {
    key: "assistant",
    title: "Der Assistent",
    short: "Fragen stellen und Arbeit abgeben",
    kinds: OFFICE,
    pages: [],
    steps: [
      {
        key: "question",
        title: "Fragen Sie ihn etwas",
        text: "Der Assistent ist auf jeder Seite da. Er liest, was Sie auch selbst sehen dürfen. Schicken Sie die Frage ab, oder schreiben Sie eine eigene.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Was ist in diesem Projekt als Nächstes zu tun?",
          answer: "next",
        },
      },
      {
        key: "card",
        title: "Geben Sie ihm Arbeit",
        text: "Fast alles, was Sie hier mit der Hand machen, können Sie ihm auftragen. Er bereitet es vor und zeigt eine Karte. Erst wenn Sie dort bestätigen, passiert es.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question:
            "Leg im Schritt „Montage“ die Aufgabe „Zählerkasten beschriften“ an.",
          answer: "task",
        },
      },
      PAST_CHATS,
    ],
  },
  {
    key: "requests",
    title: "Fehlendes anfordern",
    short: "Fotos, Unterlagen und Antworten vom Kunden holen",
    kinds: OFFICE,
    feature: "customerRequests",
    pages: ["/dashboard/warten"],
    steps: [
      {
        key: "send",
        title: "Was noch fehlt",
        text: "Fehlt ein Foto oder eine Antwort? Öffnen Sie „Etwas anfordern“, wählen oder schreiben Sie, was Sie brauchen, und fordern Sie es an. Im echten Projekt bekommt der Kunde Bescheid und wird erinnert. Aus dem Beispiel geht nichts hinaus.",
        page: PROJECT,
        places: ["ask-for"],
        goal: { by: "save", what: ["askFor"] },
      },
      {
        key: "ask",
        title: "Oder sagen Sie es dem Assistenten",
        text: "Ein Satz genügt. Sehen Sie die Karte an und bestätigen Sie sie.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Fordere beim Kunden ein Foto vom Zählerkasten an.",
          answer: "request",
        },
      },
    ],
  },
  {
    key: "appointment",
    title: "Montagetermin",
    short: "Der Kalender und wie ein Termin entsteht",
    kinds: OFFICE,
    allowed: ({ canViewCalendar }) => canViewCalendar,
    pages: ["/dashboard/montagekalender*"],
    steps: [
      {
        key: "calendar",
        title: "Der Montagekalender",
        text: "Hier sehen Sie alle Termine und freien Tage. Öffnen Sie im Menü den „Montagekalender“.",
        places: inMenu("calendar"),
        goal: { by: "open", page: "/dashboard/montagekalender" },
      },
      {
        key: "ask",
        title: "Einen Termin planen lassen",
        text: "Der Assistent sucht einen freien Tag und schlägt ihn vor. Bestätigen Sie die Karte: Im Rundgang ist das nur eine Übung, der Kalender bleibt, wie er ist.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Plane den Montagetermin für nächste Woche.",
          answer: "appointment",
        },
      },
    ],
  },
  {
    key: "messages",
    title: "Nachrichten",
    short: "Mit allen im Projekt schreiben",
    kinds: OFFICE,
    pages: [],
    steps: [
      {
        key: "open",
        title: "Unterhaltungen zum Projekt",
        text: "Was zu einem Projekt gesagt wird, bleibt beim Projekt. Öffnen Sie „Nachrichten“.",
        page: PROJECT,
        places: ["tab-messages"],
        goal: { by: "open", page: `${PROJECT}/chats*` },
      },
      {
        key: "chat",
        title: "Eine Unterhaltung öffnen",
        text: "Öffnen Sie die Unterhaltung „Team“.",
        page: `${PROJECT}/chats`,
        places: ["chat-list"],
        goal: { by: "open", page: `${PROJECT}/chats/*` },
      },
      {
        key: "write",
        title: "Eine Nachricht schreiben",
        text: "Schreiben Sie ein paar Worte und schicken Sie sie ab. Im Beispiel liest sie niemand.",
        page: `${PROJECT}/chats`,
        places: ["message-field", "chat-list"],
        goal: { by: "save", what: ["addMessage"] },
      },
      {
        key: "ask",
        title: "Oder der Assistent schreibt",
        text: "Sagen Sie ihm, worum es geht. Auf der Karte steht die fertige Nachricht, Sie können sie noch ändern.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question:
            "Schreib in die Unterhaltung „Team“, dass das Gerüst steht.",
          answer: "message",
        },
      },
    ],
  },
  {
    key: "offers",
    title: "Angebote",
    short: "Vom Projekt zum Angebot",
    kinds: OFFICE,
    feature: "offers",
    allowed: ({ canManageOffers, canSeePrices }) =>
      canManageOffers && canSeePrices,
    pages: ["/dashboard/angebote"],
    steps: [
      {
        key: "open",
        title: "Alle Angebote",
        text: "Hier stehen die Angebote aus allen Projekten. Öffnen Sie im Menü „Angebote“.",
        places: inMenu("offers"),
        goal: { by: "open", page: "/dashboard/angebote" },
      },
      {
        key: "ask",
        title: "Ein Angebot vorbereiten lassen",
        text: "Der Assistent stellt die Positionen zusammen. Freigeben und verschicken bleibt bei Ihnen. Bestätigen Sie die Karte, es ist nur eine Übung.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Bereite ein Angebot für dieses Projekt vor.",
          answer: "offer",
        },
      },
    ],
  },
  {
    key: "services",
    title: "Leistungen",
    short: "Was Ihre Firma anbietet und was dazugehört",
    kinds: ["admin"],
    feature: "services",
    pages: [`${SETTINGS}/leistungen`],
    steps: [
      {
        key: "open",
        title: "Ihre Leistungen",
        text: "Hier steht zu jeder Leistung, welche Fotos und Angaben Sie brauchen und welche Schritte folgen. Öffnen Sie „Einstellungen“ und dann „Leistungen“.",
        page: SETTINGS,
        places: ["settings-leistungen", "settings-list", ...inMenu("settings")],
        goal: { by: "open", page: `${SETTINGS}/leistungen` },
      },
      {
        key: "ask",
        title: "Eine Leistung beschreiben",
        text: "Sagen Sie in einem Satz, was Sie anbieten. Der Assistent legt die Leistung an, sie bleibt ausgeschaltet, bis Sie sie geprüft haben. Hier ist es nur eine Übung.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question:
            "Leg die Leistung „Wallbox“ an. Wir brauchen ein Foto vom Zählerkasten und die Länge der Leitung.",
          answer: "service",
        },
      },
    ],
  },
  {
    key: "questionnaires",
    title: "Fragebögen",
    short: "Anfragen kommen ausgefüllt herein",
    kinds: ["admin"],
    feature: "questionnaires",
    pages: ["/dashboard/frageboegen*"],
    steps: [
      {
        key: "open",
        title: "Ihre Fragebögen",
        text: "Kunden füllen sie auf Ihrer Website aus, und die Anfrage steht fertig im Dashboard. Öffnen Sie im Menü „Fragebögen“.",
        places: inMenu("questionnaires"),
        goal: { by: "open", page: "/dashboard/frageboegen" },
      },
      {
        key: "ask",
        title: "Einen Fragebogen bauen lassen",
        text: "Der Assistent schlägt die Fragen vor. Sie ändern danach, was Sie wollen. Bestätigen Sie die Karte, es ist nur eine Übung.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Bau mir einen Fragebogen für Wallboxen.",
          answer: "questionnaire",
        },
      },
    ],
  },
  {
    key: "processes",
    title: "Abläufe",
    short: "Was sich wiederholt, läuft von selbst",
    kinds: ["admin"],
    feature: "processes",
    pages: [`${SETTINGS}/ablaeufe`],
    steps: [
      {
        key: "open",
        title: "Ihre Abläufe",
        text: "Ein Ablauf erledigt, was bei jedem Projekt gleich ist. Öffnen Sie „Einstellungen“ und dann „Abläufe“.",
        page: SETTINGS,
        places: ["settings-ablaeufe", "settings-list", ...inMenu("settings")],
        goal: { by: "open", page: `${SETTINGS}/ablaeufe` },
      },
      {
        key: "ask",
        title: "Einen Ablauf beschreiben",
        text: "Sagen Sie, was wann passieren soll. Auf der Karte sehen Sie jeden Baustein. Das Beispielprojekt löst nie einen Ablauf aus, und hier wird auch keiner gespeichert.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question:
            "Wenn ein Angebot angenommen wird, leg die Aufgabe „Material bestellen“ an und gib dem Büro nach drei Tagen Bescheid.",
          answer: "process",
        },
      },
    ],
  },
  {
    key: "import",
    title: "Daten übernehmen",
    short: "Kunden und Projekte aus Ihren Listen",
    kinds: ["admin"],
    feature: "dataImport",
    pages: [`${SETTINGS}/importieren*`],
    steps: [
      {
        key: "open",
        title: "Listen übernehmen",
        text: "Excel, CSV und Word: Sie sehen vorher, was daraus wird, und können alles zurücknehmen. Öffnen Sie „Einstellungen“ und dann „Importieren“.",
        page: SETTINGS,
        places: [
          "settings-importieren",
          "settings-list",
          ...inMenu("settings"),
        ],
        goal: { by: "open", page: `${SETTINGS}/importieren` },
      },
      {
        key: "ask",
        title: "Die Liste dem Assistenten geben",
        text: "Im Alltag legen Sie Ihre Datei mit der Büroklammer dazu. Hier liegt eine erfundene Liste bei. Sie sehen, was er daraus liest; übernommen wird nichts.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Übernimm diese Kundenliste.",
          answer: "import",
          isAlwaysSaved: true,
        },
      },
    ],
  },
  {
    key: "today",
    title: "Ihr Tag",
    short: "Was heute ansteht",
    kinds: [...OFFICE, ...OUTSIDE],
    allowed: ({ kind, canViewCalendar }) =>
      kind === "admin" || kind === "office" || canViewCalendar,
    pages: ["/dashboard/heute", "/dashboard/aufgaben"],
    steps: [
      {
        key: "today",
        title: "Heute",
        text: "Termine, fällige Aufgaben und alles, was auf Sie wartet, auf einer Seite. Öffnen Sie im Menü „Heute“.",
        places: inMenu("today"),
        goal: { by: "open", page: "/dashboard/heute" },
        feature: "todayPage",
      },
      {
        key: "tasks",
        title: "Aufgaben",
        text: "Hier stehen Ihre Aufgaben aus allen Projekten. Öffnen Sie im Menü „Aufgaben“.",
        places: inMenu("tasks"),
        goal: { by: "open", page: "/dashboard/aufgaben" },
        feature: "allTasks",
      },
    ],
  },
  {
    key: "crewCalendar",
    title: "Ihre Termine",
    short: "Wann Sie wo montieren",
    kinds: ["crew"],
    allowed: ({ canViewCalendar }) => canViewCalendar,
    pages: ["/dashboard/montagekalender*"],
    steps: [
      {
        key: "calendar",
        title: "Der Montagekalender",
        text: "Hier stehen die Termine Ihres Teams. Öffnen Sie im Menü den „Montagekalender“.",
        places: inMenu("calendar"),
        goal: { by: "open", page: "/dashboard/montagekalender" },
      },
    ],
  },
  {
    key: "jobs",
    title: "Aufträge anderer Firmen",
    short: "Annehmen, absagen und abrechnen",
    kinds: [...OFFICE, ...OUTSIDE],
    allowed: ({ hasJobs }) => hasJobs,
    pages: ["/dashboard/auftraege"],
    steps: [
      {
        key: "open",
        title: "Ihre Aufträge",
        text: "Hier sehen Sie, was Ihnen andere Firmen anbieten, und sagen zu oder ab. Öffnen Sie im Menü „Aufträge“.",
        places: inMenu("jobs"),
        goal: { by: "open", page: "/dashboard/auftraege" },
      },
    ],
  },
  {
    key: "crewProject",
    title: "Auf der Baustelle",
    short: "Schritte, Aufgaben und Zusatzleistungen",
    kinds: OUTSIDE,
    pages: ["/dashboard", "/dashboard/submits/*"],
    steps: [
      ownProject(
        "Das ist ein echtes Projekt, an dem Sie mitarbeiten. Der Rundgang ändert darin nichts. Öffnen Sie es."
      ),
      {
        key: "steps",
        title: "Was ist zu tun?",
        text: "Öffnen Sie „Schritte“. Dort stehen die Aufgaben zum Abhaken.",
        page: PROJECT,
        places: ["tab-steps"],
        goal: { by: "open", page: `${PROJECT}/steps` },
      },
      {
        key: "onSite",
        title: "Vor Ort",
        text: "Stunden und Zusatzleistungen halten Sie gleich auf der Baustelle fest. Öffnen Sie „Vor Ort“.",
        page: PROJECT,
        places: ["tab-onSite"],
        goal: { by: "open", page: `${PROJECT}/vor-ort` },
        feature: "extraServices",
        allowed: ({ kind }) => kind === "crew",
      },
      {
        key: "messages",
        title: "Nachrichten",
        text: "Fragen ans Büro stellen Sie direkt beim Projekt. Öffnen Sie „Nachrichten“.",
        page: PROJECT,
        places: ["tab-messages"],
        goal: { by: "open", page: `${PROJECT}/chats*` },
      },
    ],
  },
  {
    key: "crewAssistant",
    title: "Der Assistent",
    short: "Fragen stellen und Stunden eintragen lassen",
    kinds: OUTSIDE,
    allowed: ({ hasAssistant }) => hasAssistant,
    pages: [],
    steps: [
      {
        key: "question",
        title: "Fragen Sie ihn etwas",
        text: "Der Assistent ist auf jeder Seite da und liest nur, was Sie auch selbst sehen. Schicken Sie die Frage ab.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Was steht diese Woche für mich an?",
          answer: "week",
        },
      },
      {
        key: "card",
        title: "Geben Sie ihm Arbeit",
        text: "Er bereitet es vor und zeigt eine Karte. Erst wenn Sie dort bestätigen, passiert es. Hier ist es nur eine Übung.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Trag mir für heute 6 Stunden Montage ein.",
          answer: "hours",
        },
        allowed: ({ kind }) => kind === "crew",
      },
      PAST_CHATS,
    ],
  },
  {
    key: "customerProject",
    title: "Ihr Projekt",
    short: "Wie weit es ist und wo Sie schreiben",
    kinds: ["customer"],
    pages: ["/dashboard", "/dashboard/submits/*"],
    steps: [
      ownProject(
        "Hier sehen Sie jederzeit, wie weit Ihr Projekt ist. Öffnen Sie es. Der Rundgang ändert darin nichts."
      ),
      {
        key: "messages",
        title: "Nachrichten",
        text: "Haben Sie eine Frage, schreiben Sie hier. Öffnen Sie „Nachrichten“.",
        page: PROJECT,
        places: ["tab-messages"],
        goal: { by: "open", page: `${PROJECT}/chats*` },
      },
      {
        key: "documents",
        title: "Dokumente",
        text: "Pläne, Fotos und Unterlagen zu Ihrem Projekt liegen hier. Öffnen Sie „Dokumente“.",
        page: PROJECT,
        places: ["tab-documents"],
        goal: { by: "open", page: `${PROJECT}/vaults*` },
      },
    ],
  },
  {
    key: "customerAssistant",
    title: "Der Assistent",
    short: "Jederzeit nachfragen",
    kinds: ["customer"],
    allowed: ({ hasAssistant }) => hasAssistant,
    pages: [],
    steps: [
      {
        key: "question",
        title: "Fragen Sie ihn etwas",
        text: "Der Assistent antwortet auch am Abend. Er liest nur, was Sie hier auch selbst sehen. Schicken Sie die Frage ab.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Wie weit ist mein Projekt?",
          answer: "progress",
        },
      },
      {
        key: "missing",
        title: "Was noch fehlt",
        text: "Braucht die Firma etwas von Ihnen, steht es oben in Ihrem Projekt. Fotos und Antworten nimmt auch der Assistent entgegen.",
        isInAssistant: true,
        goal: {
          by: "ask",
          question: "Was braucht ihr noch von mir?",
          answer: "missing",
        },
        feature: "customerRequests",
      },
    ],
  },
  {
    key: "limits",
    title: "Was er nicht tut",
    short: "Wo der Assistent aufhört und Sie entscheiden",
    kinds: [...OFFICE, ...OUTSIDE],
    allowed: ({ hasAssistant }) => hasAssistant,
    pages: [],
    steps: [LIMITS],
  },
  {
    key: "again",
    title: "Jederzeit wieder",
    short: "Wo Sie den Rundgang wiederfinden",
    kinds: ["admin", "office", "crew", "guest", "customer"],
    pages: ["/dashboard/hilfe*"],
    steps: [AGAIN],
  },
];

type IsOn = (feature: FeatureKey) => boolean;

const fits = (
  { feature, allowed }: Pick<TourChapter, "feature" | "allowed">,
  viewer: TourViewer,
  isOn: IsOn
): boolean => (!feature || isOn(feature)) && (!allowed || allowed(viewer));

/** Every `{…}` of it can be filled in. */
const isFilled = (address: string, project: TourProject | null): boolean =>
  (!address.includes("{project}") || !!project) &&
  (!address.includes("{step}") || !!project?.stepId);

export const filled = (address: string, project: TourProject | null): string =>
  address
    .replace("{project}", project?.id ?? "")
    .replace("{step}", project?.stepId ?? "");

/** What of a chapter this person can do. */
export const stepsOf = (
  chapter: TourChapter,
  viewer: TourViewer,
  isOn: IsOn,
  project: TourProject | null
): TourStep[] =>
  chapter.steps.filter((step) => {
    const addresses = [
      step.page ?? "",
      step.goal.by === "open" ? step.goal.page : "",
    ];
    return (
      fits(step, viewer, isOn) &&
      // Nobody is shown an assistant they do not have. Used up for today is
      // something else: then there are the stored answers.
      (!step.isInAssistant || viewer.hasAssistant) &&
      (!step.needsProject || !!project) &&
      addresses.every((address) => isFilled(address, project))
    );
  });

/** The chapters of this person, in order. None: there is no tour for them. */
export function chaptersFor(
  viewer: TourViewer,
  isOn: IsOn,
  project: TourProject | null,
  { hidden }: Pick<TourSetup, "hidden"> = { hidden: [] }
): TourChapter[] {
  const own = TOUR_CHAPTERS.filter(
    (chapter) =>
      chapter.kinds.includes(viewer.kind) &&
      !hidden.includes(chapter.key) &&
      fits(chapter, viewer, isOn) &&
      stepsOf(chapter, viewer, isOn, project).length > 0
  );
  // Only where the tour is: that alone is none.
  return own.some(({ key }) => key !== "again") ? own : [];
}

export const findChapter = (key: unknown): TourChapter | undefined =>
  TOUR_CHAPTERS.find((chapter) => chapter.key === key);

/** Is this page open? `*` stands for whatever follows, also for more parts. */
export function isPage(path: string, pattern: string): boolean {
  const clean = path.replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (!pattern.endsWith("*")) return clean === pattern;
  const start = pattern.slice(0, -1);
  return start.endsWith("/")
    ? clean.startsWith(start) && clean.length > start.length
    : clean === start || clean.startsWith(`${start}/`);
}

/** The chapter about a page, for „Zeig mir diese Seite“. */
export const chapterAbout = (
  path: string,
  chapters: readonly TourChapter[]
): TourChapter | undefined =>
  chapters
    .flatMap((chapter) =>
      chapter.pages
        .filter((page) => isPage(path, page))
        .map((page) => ({ chapter, length: page.length }))
    )
    .sort((a, b) => b.length - a.length)[0]?.chapter;

/** All names a page has to have somewhere, for the test. */
export const TOUR_PLACES: readonly string[] = Array.from(
  new Set(
    TOUR_CHAPTERS.flatMap(({ steps }) =>
      steps.flatMap(({ places }) => places ?? [])
    )
  )
);

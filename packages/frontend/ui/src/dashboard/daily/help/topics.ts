/**
 * The pages of „Hilfe“ — pure. Short and in the words of the screen, after
 * docs/anleitung-auftragsabwicklung.md. If a button gets another name, or
 * something works differently, the sentence here changes with it.
 */
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import type { Viewer } from "../../shared/viewer";

export interface HelpPart {
  title: string;
  /** Only while this is switched on. */
  feature?: FeatureKey;
  /** One after the other. */
  steps?: readonly string[];
  /** In any order. */
  text?: readonly string[];
}

export const HELP_GROUPS = {
  start: "Zum Anfang",
  projects: "Projekte",
  money: "Angebote und Geld",
  company: "Die Firma",
} as const;

export interface HelpTopic {
  /** Address: /dashboard/hilfe/<key>. */
  key: string;
  title: string;
  /** One sentence for the list. */
  short: string;
  group: keyof typeof HELP_GROUPS;
  allowed: (viewer: Viewer) => boolean;
  feature?: FeatureKey;
  /** Where „?“ leads here; `*` is any one part of an address. */
  pages: readonly string[];
  /** Other words people look for. */
  words?: string;
  parts: readonly HelpPart[];
}

const everybody = () => true;
const inOffice = (viewer: Viewer) => viewer.canSearchUsers;
const isAdmin = (viewer: Viewer) => viewer.isAdmin;
/** Customers, and whoever is not part of a company. */
const isCustomer = (viewer: Viewer) => viewer.canSignUpTeam;
/** On site, not in the office. */
const isOnSite = (viewer: Viewer) => !isCustomer(viewer) && !inOffice(viewer);
/** An admin of a company that is not SYNERGIE. */
const isAdminOfCompany = (viewer: Viewer) =>
  viewer.isAdmin && !viewer.isOperator;
const isOperatorAdmin = (viewer: Viewer) => viewer.isAdmin && viewer.isOperator;

const PROJECT = "/dashboard/submits/*";

const ASSISTANT_WORDS = "KI Claude Chat fragen Karte Ausführen";
const ASSISTANT_CARDS: HelpPart = {
  title: "Wenn er etwas eintragen soll",
  text: [
    "Er legt Ihnen eine Karte vor. Erst wenn Sie auf „Ausführen“ klicken, geschieht etwas. Vorher können Sie dort noch etwas ändern.",
  ],
};

const PAST_CHATS: HelpPart = {
  title: "Frühere Gespräche",
  text: [
    "„Neues Gespräch“ legt das jetzige zu den früheren. Mit der Uhr oben im Fenster finden Sie sie wieder: suchen, lesen, umbenennen, weiterführen oder löschen. Nur Sie sehen Ihre Gespräche.",
    "Wie lange ein Gespräch bleibt, steht unter dem Eingabefeld. Steht darüber „Das Büro kann dieses Gespräch lesen“, können Administratoren lesen, was Sie ab dann schreiben.",
  ],
};

export const HELP_TOPICS: readonly HelpTopic[] = [
  // --- For customers
  {
    key: "ihr-projekt",
    title: "Ihr Projekt",
    short: "Wo Sie sehen, wie weit alles ist.",
    group: "start",
    allowed: isCustomer,
    pages: ["/dashboard", PROJECT],
    words: "Stand Anfrage Kunde Fortschritt Foto hochladen abgeben",
    parts: [
      {
        title: "Wie weit ist alles?",
        text: [
          "Auf der ersten Seite stehen Ihre Anfragen. Ein Klick auf die Karte öffnet das Projekt.",
          "Oben sehen Sie, in welchem Abschnitt Ihr Projekt ist: Anfrage, Angebot, Planung, Montage oder Abschluss.",
          "Müssen Sie etwas tun, steht es auf der „Übersicht“.",
        ],
      },
      {
        title: "Wir brauchen etwas von Ihnen",
        feature: "customerRequests",
        steps: [
          "Öffnen Sie das Projekt. Ganz oben steht „Das brauchen wir von Ihnen“.",
          "Machen Sie das Foto gleich mit dem Handy, wählen Sie eine Datei oder schreiben Sie die Antwort.",
          "Klicken Sie auf „Abgeben“. Solange niemand „Passt“ gesagt hat, können Sie es noch austauschen.",
        ],
      },
      {
        title: "Wie oft wir uns melden",
        feature: "customerProgress",
        text: [
          "Unter „Worüber wir Sie informieren“ wählen Sie: bei jeder Neuigkeit, einmal pro Woche oder nur, wenn Sie etwas tun müssen. Für E-Mail und App getrennt.",
        ],
      },
      {
        title: "Etwas an den Angaben stimmt nicht",
        steps: [
          "Öffnen Sie das Projekt und klicken Sie auf „Übersicht“.",
          "Klicken Sie auf „Alle Angaben ansehen“ und dann auf „Bearbeiten“.",
          "Ändern Sie, was nicht stimmt, und klicken Sie auf „Speichern“.",
        ],
      },
      {
        title: "Sie finden Ihr Projekt nicht",
        text: [
          "Melden Sie sich mit der E-Mail-Adresse an, die Sie bei der Anfrage angegeben haben.",
          "Hilft das nicht, schreiben Sie bitte der Firma, die für Sie arbeitet.",
        ],
      },
    ],
  },
  {
    key: "ihr-termin",
    title: "Ihr Montagetermin",
    short: "Einen Termin aussuchen oder verschieben.",
    group: "projects",
    allowed: isCustomer,
    pages: [`${PROJECT}/montagekalender`],
    words: "Termin buchen absagen verschieben",
    parts: [
      {
        title: "Termin selbst aussuchen",
        feature: "customerSelfBooking",
        steps: [
          "Öffnen Sie das Projekt und klicken Sie auf „Termin“.",
          "Wählen Sie einen freien Tag und bestätigen Sie ihn.",
          "Sie bekommen eine E-Mail mit dem Termin.",
        ],
      },
      {
        title: "Der Termin passt nicht mehr",
        text: [
          "Einen Termin, den Sie selbst gewählt haben, ändern Sie auf derselben Seite.",
          "Hat die Firma den Termin geplant, schreiben Sie ihr bitte eine Nachricht im Projekt.",
        ],
      },
    ],
  },
  {
    key: "ihr-angebot",
    title: "Ihr Angebot",
    short: "Das Angebot ansehen, fragen und annehmen.",
    group: "money",
    allowed: isCustomer,
    feature: "offers",
    pages: [`${PROJECT}/angebot`],
    words: "Preis annehmen ablehnen PDF",
    parts: [
      {
        title: "Ansehen",
        text: [
          "Sobald das Angebot fertig ist, bekommen Sie eine E-Mail mit dem Link. Im Projekt steht es unter „Angebot“, auch als PDF.",
          "Haben Sie Fragen, schreiben Sie bitte eine Nachricht im Projekt.",
        ],
      },
      {
        title: "Annehmen oder ablehnen",
        feature: "offerAcceptOnline",
        text: [
          "Beides geht direkt beim Angebot. Vor dem Annehmen sehen Sie noch einmal, was Sie beauftragen.",
        ],
      },
    ],
  },

  // --- For everybody
  {
    key: "rundgang",
    title: "Rundgang",
    short: "Das Dashboard Schritt für Schritt ausprobieren.",
    group: "start",
    allowed: everybody,
    feature: "tour",
    pages: ["/dashboard/einstellungen/rundgang"],
    words: "Tour Anleitung Einführung Kapitel Beispiel üben lernen zeigen",
    parts: [
      {
        title: "Starten und fortsetzen",
        steps: [
          "Öffnen Sie „Hilfe“ und dann „Rundgang“.",
          "Klicken Sie auf „Rundgang starten“, oder bei einem einzelnen Kapitel auf „Zeigen“.",
          "Ein Rahmen zeigt, wo es weitergeht. Klicken Sie dort selbst; danach kommt der nächste Schritt von allein.",
        ],
        text: [
          "Mit dem × hören Sie auf. Ihr Stand bleibt, auch auf einem anderen Gerät.",
          "Auf vielen Seiten finden Sie neben der Überschrift das „?“ und darin „Zeig mir diese Seite“.",
        ],
      },
      {
        title: "Es geht nichts hinaus",
        text: [
          "Das Büro übt in einem erfundenen Projekt. Alle anderen sehen ihr eigenes Projekt, und geändert wird darin nichts.",
          "Karten des Assistenten sind im Rundgang Übungen. Steht „Beispiel: gespeicherte Antwort“ dabei, hat nicht der Assistent selbst geantwortet.",
        ],
      },
    ],
  },
  {
    key: "zurechtfinden",
    title: "Sich zurechtfinden",
    short: "Menü, Suche und Mitteilungen.",
    group: "start",
    allowed: (viewer) => !isCustomer(viewer),
    pages: ["/dashboard/heute", "/dashboard/mitteilungen", "/dashboard/ich"],
    words: "Startseite Handy Glocke Lupe Übersicht",
    parts: [
      {
        title: "Das Menü",
        text: [
          "Am Computer steht das Menü oben. Am Handy öffnen Sie es mit den drei Strichen links oben.",
          "Was Sie selten brauchen, steht unter „Verwaltung“.",
          "Ihre eigenen Einstellungen und „Abmelden“ finden Sie rechts oben neben Ihrem Bild.",
        ],
      },
      {
        title: "Heute",
        feature: "todayPage",
        text: [
          "Diese Seite zeigt Termine, fällige Aufgaben und ungelesene Nachrichten.",
          "Unter „Wartet auf Sie“ steht, was ohne Sie nicht weitergeht.",
        ],
      },
      {
        title: "Etwas suchen",
        feature: "globalSearch",
        text: [
          "Klicken Sie auf die Lupe rechts oben. Am Computer geht auch Strg und K, am Mac ⌘ und K.",
          "Mehrere Wörter machen die Suche genauer, zum Beispiel „Müller Montage“. Ein Tippfehler macht nichts.",
        ],
      },
      {
        title: "Mitteilungen",
        feature: "notificationCenter",
        text: [
          "Die Glocke rechts oben zeigt, was neu ist. Ein Klick führt hin.",
          "Was auch per E-Mail kommen soll, stellen Sie unter „Persönliche Einstellungen“ → „Mitteilungen“ ein.",
          "Mit der durchgestrichenen Glocke neben einem Eintrag wird ein Projekt stumm.",
        ],
      },
    ],
  },
  {
    key: "nachrichten",
    title: "Nachrichten und Dateien",
    short: "Schreiben, Fotos schicken und Dateien ablegen.",
    group: "projects",
    allowed: everybody,
    pages: [
      `${PROJECT}/chats`,
      `${PROJECT}/chat`,
      `${PROJECT}/vaults`,
      `${PROJECT}/assets`,
    ],
    words: "Chat Foto Anhang Dokumente Ordner hochladen herunterladen",
    parts: [
      {
        title: "Eine Nachricht schreiben",
        steps: [
          "Öffnen Sie das Projekt und klicken Sie auf „Nachrichten“.",
          "Klicken Sie auf eine Unterhaltung und schreiben Sie unten.",
          "Mit „Anhang“ (die Büroklammer) hängen Sie ein Foto oder eine Datei an.",
          "Klicken Sie auf „Senden“.",
        ],
      },
      {
        title: "Eine Nachricht zurücknehmen",
        feature: "messageDelete",
        text: [
          "Klicken Sie neben Ihrer Nachricht auf den Papierkorb und dann auf „Löschen“. Die anderen sehen „Nachricht gelöscht“.",
          "Eine E-Mail, die schon verschickt ist, lässt sich nicht zurückholen.",
        ],
      },
      {
        title: "Dateien im Projekt",
        text: [
          "Dateien liegen im Projekt unter „Dokumente“ in Ordnern. Dort laden Sie auch neue hoch, bis 500 MB je Datei.",
          "Öffnen kann eine Datei nur, wer angemeldet ist und den Ordner sehen darf. Einen Link weiterzuschicken bringt deshalb nichts.",
        ],
      },
    ],
  },
  {
    key: "konto",
    title: "Ihr Konto",
    short: "Passwort, Name und eigene Einstellungen.",
    group: "start",
    allowed: everybody,
    pages: ["/dashboard/user/profile", "/dashboard/ich"],
    words:
      "Passwort E-Mail-Adresse Profil Sprache Englisch Kalender löschen abmelden",
    parts: [
      {
        title: "Passwort und E-Mail-Adresse",
        text: [
          "Klicken Sie rechts oben auf Ihr Bild und dann auf „Manage account“. Dieses Fenster gibt es nur auf Englisch.",
        ],
      },
      {
        title: "Name, Telefon und Bild",
        feature: "personalProfile",
        text: [
          "Das ändern Sie rechts oben unter „Persönliche Einstellungen“ → „Name, Telefon und Bild“.",
        ],
      },
      {
        title: "Deutsch oder Englisch",
        feature: "personalProfile",
        text: [
          "Klicken Sie rechts oben auf die vier Quadrate neben Ihrem Bild und dann auf „English“ oder „Deutsch“. Auch E-Mails und Mitteilungen bekommen Sie dann in dieser Sprache.",
          "PDFs sind immer auf Deutsch. Was jemand geschrieben hat, bleibt, wie es ist.",
        ],
      },
      {
        title: "Termine im eigenen Kalender",
        feature: "personalCalendar",
        text: [
          "Unter „Persönliche Einstellungen“ → „Kalender-Link“ bekommen Sie eine Adresse für den Kalender am Handy. Geben Sie diese nicht weiter.",
        ],
      },
      {
        title: "Konto löschen",
        feature: "accountDeletion",
        text: [
          "Das geht unter „Persönliche Einstellungen“ → „Konto löschen“. Vorher steht dort, was mit Ihren Beiträgen geschieht.",
        ],
      },
    ],
  },
  {
    key: "app",
    title: "Die App",
    short: "Das Dashboard als Programm für Handy und Computer.",
    group: "start",
    allowed: everybody,
    feature: "appSignIn",
    pages: [],
    words: "Synergie iPhone Android Windows Mac anmelden installieren",
    parts: [
      {
        title: "In der App anmelden",
        steps: [
          "Öffnen Sie die App „Synergie“ und tippen Sie auf „Im Browser anmelden“.",
          "Melden Sie sich dort an wie immer.",
          "Tippen Sie auf „In der App weiter“.",
        ],
      },
      {
        title: "Mitteilungen aufs Handy",
        feature: "appPush",
        text: [
          "Unter „Persönliche Einstellungen“ → „Mitteilungen“ wählen Sie, was aufs Handy kommt. Dort steht nur, dass es etwas Neues gibt, nie ein Name.",
        ],
      },
    ],
  },
  {
    key: "ihr-assistent",
    title: "Der Assistent",
    short: "Fragen zu Ihrem Projekt stellen.",
    group: "start",
    allowed: isCustomer,
    feature: "dashboardAssistantCustomers",
    pages: [],
    words: ASSISTANT_WORDS,
    parts: [
      {
        title: "Etwas fragen",
        text: [
          "Klicken Sie rechts unten auf „Assistent“ und fragen Sie, zum Beispiel: „Wann kommt das Montageteam?“ Er ist eine KI und sieht nur Ihr Projekt.",
        ],
      },
      ASSISTANT_CARDS,
      PAST_CHATS,
    ],
  },
  {
    key: "assistent-vor-ort",
    title: "Der Assistent",
    short:
      "Fragen zu Terminen und Aufträgen stellen, Stunden eintragen lassen.",
    group: "start",
    allowed: isOnSite,
    feature: "dashboardAssistantCrew",
    pages: [],
    words: ASSISTANT_WORDS,
    parts: [
      {
        title: "Etwas fragen oder eintragen lassen",
        text: [
          "Klicken Sie rechts unten auf „Assistent“, zum Beispiel: „Wo bin ich morgen?“ oder „Trag heute 7 bis 15:30 ein.“ Er ist eine KI und sieht nur, was Sie selbst sehen dürfen.",
        ],
      },
      ASSISTANT_CARDS,
      PAST_CHATS,
    ],
  },
  {
    key: "assistent",
    title: "Der Assistent",
    short: "Nachfragen, vorbereiten und eintragen lassen.",
    group: "start",
    allowed: inOffice,
    feature: "dashboardAssistant",
    pages: [],
    words: ASSISTANT_WORDS,
    parts: [
      {
        title: "Etwas fragen",
        text: [
          "Klicken Sie rechts unten auf „Assistent“, zum Beispiel: „Was ist heute zu tun?“ oder „Welche Rechnungen sind offen?“ Er ist eine KI und sieht nur, was Sie selbst sehen dürfen.",
        ],
      },
      ASSISTANT_CARDS,
      PAST_CHATS,
      {
        title: "Wichtiges und Verbotenes",
        text: [
          "Freigeben, versenden und Einstellungen ändern steht immer allein auf einer Karte. Beim Löschen und bei Rechten fragt sie ein zweites Mal.",
          "Bankdaten, Zahlungsmittel und den Zugang für Hilfe ändern nur Sie selbst. Er zeigt Ihnen, wo.",
        ],
      },
      {
        title: "Wie Ihre Firma arbeitet",
        feature: "assistantKnowledge",
        text: [
          "Unter „Einstellungen“ → „Claude“ schreiben Administratoren auf, was er über die Firma wissen soll.",
        ],
      },
      {
        title: "Wie lange Gespräche bleiben",
        text: [
          "Administratoren legen das unter „Einstellungen“ → „Claude“ fest. Für ein einzelnes Projekt geht es dort unter „Mehr“ → „Gespräche behalten“. Wird eine Frist kürzer, sehen Sie vorher, wie viele Gespräche sofort wegfallen.",
        ],
      },
    ],
  },

  // --- On site
  {
    key: "baustelle",
    title: "Auf der Baustelle",
    short: "Termine, Unterlagen, Aufgaben und Stunden.",
    group: "projects",
    allowed: isOnSite,
    pages: [
      "/dashboard",
      "/dashboard/montagekalender",
      "/dashboard/aufgaben",
      PROJECT,
    ],
    words: "Monteur Montage Stunden Foto Material Abnahme Unterschrift",
    parts: [
      {
        title: "Ihre Termine",
        text: [
          "Im Menü unter „Montagekalender“ stehen Ihre Termine mit Adresse, Telefon und Unterlagen.",
        ],
      },
      {
        title: "Termin bestätigen",
        feature: "teamConfirmation",
        text: [
          "Klicken Sie beim Termin auf „Termin bestätigen“ oder auf „Geht nicht“. Bei einem Nein schreiben Sie bitte den Grund dazu.",
        ],
      },
      {
        title: "Aufgaben abhaken",
        feature: "stepTasks",
        text: [
          "Öffnen Sie im Projekt den Schritt und haken Sie bei „Aufgaben“ ab, was erledigt ist. Steht „Foto nötig“ dabei, machen Sie zuerst das Foto.",
        ],
      },
      {
        title: "Stunden und Zusatzleistungen",
        feature: "extraServices",
        text: [
          "Beides tragen Sie im Projekt unter „Vor Ort“ ein. Bei einer Zusatzleistung hilft ein Foto. Das Büro prüft sie und trägt den Preis ein.",
        ],
      },
      {
        title: "Unterlagen für die Baustelle",
        feature: "workDocuments",
        text: [
          "Freigegebene Unterlagen stehen im Projekt unter „Unterlagen“, auch als PDF.",
        ],
      },
      {
        title: "Abnahme unterschreiben lassen",
        feature: "signatures",
        steps: [
          "Klicken Sie unter „Unterlagen“ auf „Neues Protokoll“.",
          "Tragen Sie Mängel ein, am besten mit Foto.",
          "„Weiter zum Unterschreiben“ zeigt alles noch einmal. Geben Sie dem Kunden das Handy, danach unterschreiben Sie.",
        ],
      },
    ],
  },

  // --- Office
  {
    key: "anfragen",
    title: "Anfragen",
    short: "Anfragen finden und selbst eintragen.",
    group: "projects",
    allowed: inOffice,
    pages: ["/dashboard", PROJECT, `${PROJECT}/angaben`],
    words: "Projekt Kunde neue Anfrage eintragen WhatsApp Telefon Fragebogen",
    parts: [
      {
        title: "Eine Anfrage finden",
        text: [
          "Unter „Alle Anfragen“ zeigen die Kacheln, wie viele Anfragen bei welchem Schritt stehen. Ein Klick zeigt nur diese.",
          "Im Suchfeld geht Name, E-Mail, Telefon, Adresse oder Projekt.",
          "Eine blaue Zahl auf der Karte heißt: So viele Nachrichten haben Sie dort noch nicht gelesen.",
        ],
      },
      {
        title: "Eine Anfrage selbst eintragen",
        steps: [
          "Klicken Sie auf „Neue Anfrage“.",
          "Füllen Sie das Formular aus. Ein Name reicht für den Anfang.",
          "Haken Sie die „Leistungen“ an. Darunter steht, welche Schritte gleich angelegt werden.",
          "Klicken Sie auf „Anlegen“.",
        ],
      },
      {
        title: "Schneller mit einer Nachricht",
        feature: "messagePasteDraft",
        text: [
          "Fügen Sie ganz oben den Text aus WhatsApp oder der E-Mail ein und klicken Sie auf „Formular ausfüllen“. Schauen Sie danach alles durch.",
        ],
      },
      {
        title: "Angaben ändern",
        text: [
          "Im Projekt: „Übersicht“ → „Alle Angaben ansehen“ → „Bearbeiten“ → „Speichern“.",
          "Trägt eine Anfrage eine E-Mail-Adresse, sieht der Kunde sie, sobald er sich damit anmeldet. Auch die Notiz.",
        ],
      },
      {
        title: "Was von selbst läuft",
        feature: "processes",
        text: [
          "Läuft in einem Projekt ein Ablauf, steht auf der „Übersicht“ unter „Abläufe“, worauf er wartet und seit wann.",
          "Dort stimmen Sie zu, lassen ihn gleich weitergehen, überspringen etwas oder halten ihn an. „Was bisher geschah“ zeigt alles, was er getan hat.",
        ],
      },
      {
        title: "Dateien aus dem Fragebogen",
        feature: "keepQuestionnaireFiles",
        text: [
          "Sie bleiben, solange es die Anfrage gibt, und werden mit ihr gelöscht. Das gilt für alles, was Kunden hochgeladen haben, seit „Dateien aus dem Fragebogen behalten“ eingeschaltet ist. Früheres und nie Abgeschicktes geht nach 30 Tagen.",
        ],
      },
    ],
  },
  {
    key: "anfordern",
    title: "Etwas vom Kunden brauchen",
    short: "Fotos, Dokumente und Antworten anfordern.",
    group: "projects",
    allowed: inOffice,
    feature: "customerRequests",
    pages: ["/dashboard/warten"],
    words: "Foto Zählerkasten fehlt Unterlagen erinnern Frist nachfragen",
    parts: [
      {
        title: "Anfordern",
        steps: [
          "Öffnen Sie das Projekt und klicken Sie auf der „Übersicht“ auf „Etwas anfordern“.",
          "Haken Sie an, was fehlt, oder schreiben Sie selbst etwas dazu. Was schon im Fragebogen steht, ist nicht angehakt.",
          "Lesen Sie unten, was verschickt wird, und klicken Sie auf „Anfordern“.",
        ],
      },
      {
        title: "Wenn es da ist",
        text: [
          "„Passt“ nimmt es an. „Bitte noch einmal“ fragt nach dem Grund; den liest der Kunde.",
          "Fotos und Dokumente liegen im Ordner „Vom Kunden“. Den sehen nur das Büro und der Kunde, bis Sie ihn für andere freigeben.",
        ],
      },
      {
        title: "Warten auf Kunden",
        text: [
          "Diese Seite zeigt alle Projekte, bei denen noch etwas fehlt, das Älteste zuerst. Haken Sie mehrere an und klicken Sie auf „Jetzt erinnern“.",
          "Das Dashboard erinnert auch von selbst, nie in der Nacht. Wie oft, steht unter „Einstellungen“ → „Funktionen“ → „Fehlendes anfordern“.",
        ],
      },
    ],
  },
  {
    key: "schritte",
    title: "Schritte",
    short: "Schritte anlegen, weiterschalten und freigeben.",
    group: "projects",
    allowed: inOffice,
    pages: [`${PROJECT}/steps`, "/dashboard/vorlagen"],
    words: "Status Vorlage Freigabe Stand erledigt",
    parts: [
      {
        title: "Weiterschalten",
        text: [
          "Ist ein Schritt fertig, klicken Sie bei ihm auf „Erledigt, weiter zu: …“ und dann auf „Ja, weiter“. Alle im Projekt sehen den neuen Stand, auch der Kunde.",
          "Zu einem anderen Schritt springen Sie mit „Mehr“ → „Als aktuellen Schritt setzen“.",
        ],
      },
      {
        title: "Schritte anlegen",
        text: [
          "Hat das Projekt noch keine, klicken Sie auf „Vorlage verwenden“. Bei der passenden steht „Empfohlen“.",
          "Einen eigenen legen Sie unten mit „Schritt hinzufügen“ an.",
          "Mit „Mehr“ → „Nach oben“ oder „Nach unten“ ändern Sie die Reihenfolge.",
        ],
      },
      {
        title: "Einen Schritt freigeben",
        steps: [
          "Klicken Sie auf den Schritt, dann auf „Einstellungen“ und „Bearbeiten“.",
          "Wählen Sie „Alle bei dieser Anfrage“ oder fügen Sie einzelne Personen hinzu.",
          "Klicken Sie auf „Speichern“. Vorher sehen den Schritt nur Sie und das Büro.",
        ],
      },
      {
        title: "Vorlagen ändern",
        feature: "stepTemplateEditor",
        text: [
          "Das machen Administratoren unter „Vorlagen für Schritte“. Projekte, die es schon gibt, bleiben, wie sie sind.",
        ],
      },
    ],
  },
  {
    key: "personen",
    title: "Leute ins Projekt holen",
    short: "Kunden, Kollegen und Subfirmen einladen.",
    group: "projects",
    allowed: inOffice,
    pages: [`${PROJECT}/members`],
    words: "Einladung Rechte Zugriff Subfirma Teilnehmer",
    parts: [
      {
        title: "Eine Person einladen",
        steps: [
          "Öffnen Sie das Projekt und klicken Sie auf „Personen“.",
          "Klicken Sie auf „Person einladen“ und tragen Sie die E-Mail-Adresse ein.",
          "Haken Sie die Rechte an und klicken Sie auf „Einladung senden“.",
        ],
      },
      {
        title: "Was die Rechte heißen",
        text: [
          "„Lesen“ heißt: nur schauen. „Schreiben“ heißt: mitarbeiten.",
          "„Rechte zuteilen“ heißt: selbst Leute einladen. Das geben Sie nur, wem Sie ganz vertrauen.",
          "Interne Notizen gehören in einen Schritt, den Sie nicht freigeben. Name, Adresse und Notiz sehen alle im Projekt.",
        ],
      },
      {
        title: "Eine andere Firma beauftragen",
        feature: "guestCompanies",
        text: [
          "Unter „Personen“ → „Andere Firmen“ → „Subfirma einladen“ schreiben Sie, was zu tun ist und wann. Die Firma sieht nur dieses Projekt und nie Ihre Preise.",
        ],
      },
    ],
  },
  {
    key: "termine",
    title: "Montagetermine",
    short: "Termine planen, ändern und absagen.",
    group: "projects",
    allowed: inOffice,
    pages: [`${PROJECT}/montagekalender`, "/dashboard/montagekalender"],
    words: "Kalender Montage buchen reservieren verschieben Gerüst Kran",
    parts: [
      {
        title: "Einen Termin planen",
        steps: [
          "Öffnen Sie das Projekt und klicken Sie auf „Termin“ → „Termin planen“.",
          "Lassen Sie „Automatisch nach Fähigkeiten“ stehen oder wählen Sie eine Montagefirma.",
          "Klicken Sie auf einen Tag und dann auf „Ja, buchen“.",
        ],
      },
      {
        title: "Gut zu wissen",
        text: [
          "Steht „Leistung fehlt“ dabei, ist die Dauer nur geschätzt.",
          "Mit „Termin ändern“ und „Termin absagen“ geht es später weiter.",
          "Alle Termine zusammen stehen im Menü unter „Montagekalender“.",
        ],
      },
      {
        title: "Nur reservieren",
        feature: "bookingHold",
        text: [
          "Haken Sie beim Planen „Nur reservieren, bis der Auftrag kommt“ an. Kommt keiner, werden die Tage nach dem letzten Tag wieder frei.",
        ],
      },
      {
        title: "Geräte und Fahrzeuge",
        feature: "equipment",
        text: [
          "Beim Planen haken Sie an, was gebraucht wird. Ist etwas schon vergeben, steht es dabei.",
        ],
      },
    ],
  },
  {
    key: "teams",
    title: "Teams und Anträge",
    short: "Montageteams, ihre Fähigkeiten und ihre Leute.",
    group: "company",
    allowed: (viewer) => viewer.isMontageAdmin,
    pages: ["/dashboard/montagekalender/verwaltung"],
    words: "Montageteam Benutzer Rechte Vorlage Geräte",
    parts: [
      {
        title: "Teams",
        text: [
          "Bei jedem Team steht, was es kann. Danach sucht der Kalender ein Team für einen Termin aus.",
          "Möchte jemand mitarbeiten, steht der Antrag auf derselben Seite. Dort bestätigen Sie ihn oder lehnen ab.",
        ],
      },
      {
        title: "Rechte für Mitarbeiter",
        text: [
          "Unter „Benutzer & Rechte“ wählen Sie eine „Vorlage“, zum Beispiel „Büro“ oder „Monteur“, und klicken auf „Übernehmen“. Danach können Sie jeden Haken noch ändern.",
        ],
      },
    ],
  },
  {
    key: "vor-ort",
    title: "Aufgaben, Material und Stunden",
    short: "Was zu tun ist, was fehlt und was passiert ist.",
    group: "projects",
    allowed: inOffice,
    pages: [`${PROJECT}/material`, `${PROJECT}/vor-ort`, "/dashboard/aufgaben"],
    words: "Aufgabe Frist Material Stunden Zusatzleistung Regie",
    parts: [
      {
        title: "Aufgaben",
        feature: "stepTasks",
        text: [
          "Sie stehen im Schritt bei „Aufgaben“. Mit „Person und Frist festlegen“ sagen Sie, wer etwas bis wann macht.",
        ],
      },
      {
        title: "Alle Aufgaben auf einen Blick",
        feature: "allTasks",
        text: [
          "Im Menü unter „Aufgaben“ stehen die Aufgaben aller Projekte und solche ohne Projekt.",
        ],
      },
      {
        title: "Material",
        feature: "materialList",
        text: [
          "Unter „Material“ übernehmen Sie die Liste aus dem Angebot oder aus einer Tabelle. „Nur was noch fehlt“ zeigt den Rest.",
          "Nach der Montage tragen Sie „Tatsächlich verbaut“ ein.",
        ],
      },
      {
        title: "Stunden und Zusatzleistungen",
        feature: "extraServices",
        text: [
          "Beides steht im Projekt unter „Vor Ort“. Bei einer Zusatzleistung klicken Sie auf „Prüfen“, tragen den Preis ein und zeigen sie dem Kunden. Er sieht sie ohne Preis.",
        ],
      },
    ],
  },
  {
    key: "unterlagen",
    title: "Unterlagen und Abschlussmappe",
    short: "Unterlagen für die Baustelle und für den Kunden.",
    group: "projects",
    allowed: inOffice,
    pages: [`${PROJECT}/unterlagen`],
    words: "Arbeitsanweisung Protokoll Abnahme Unterschrift Mappe ZIP",
    parts: [
      {
        title: "Für die Baustelle",
        feature: "workDocuments",
        steps: [
          "Klicken Sie im Projekt auf „Unterlagen“ und bei der Unterlage auf „Anlegen“.",
          "Prüfen Sie die Texte. Was das Projekt schon weiß, ist eingetragen.",
          "Klicken Sie auf „Freigeben“. Erst dann sieht sie das Montageteam.",
        ],
      },
      {
        title: "Abnahmeprotokoll",
        feature: "signatures",
        text: [
          "Mit „Neues Protokoll“ halten Sie fest, was passt und was nicht. Danach unterschreiben beide am Handy und bekommen das PDF per E-Mail.",
        ],
      },
      {
        title: "Abschlussmappe für den Kunden",
        feature: "handoverFolder",
        text: [
          "Haken Sie bei „Dateien auswählen“ an, was hinein soll. „Für den Kunden freigeben“ zeigt vorher jede Datei, die er sehen wird.",
        ],
      },
    ],
  },
  {
    key: "kontakte",
    title: "Kontakte",
    short: "Wer schon einmal angefragt hat.",
    group: "projects",
    allowed: (viewer) => viewer.canSeeContacts,
    feature: "contacts",
    pages: ["/dashboard/kontakte", "/dashboard/kontaktdateien"],
    words: "Adresse Kunde Excel CSV doppelt Datenschutz",
    parts: [
      {
        title: "So entstehen sie",
        text: [
          "Jede Anfrage legt ihren Kontakt selbst an. Gleiche E-Mail-Adresse heißt gleicher Kontakt.",
          "Beim Kontakt stehen alle Anfragen, Angebote und Rechnungen. Notiz und Markierungen sieht nur das Büro.",
        ],
      },
      {
        title: "Unter „Mehr“",
        text: [
          "„Liste einlesen“ nimmt Excel- und CSV-Dateien. Sie sehen zuerst, was geschehen würde.",
          "„Doppelte finden“ zeigt Kontakte, die dieselbe Person sein könnten.",
          "Fragt jemand, was über ihn gespeichert ist, hilft beim Kontakt „Mehr“ → „Datenschutz“.",
        ],
      },
    ],
  },
  {
    key: "frageboegen",
    title: "Eigene Fragebögen",
    short: "Fragebögen bauen und auf die eigene Website stellen.",
    group: "company",
    allowed: isAdmin,
    feature: "questionnaires",
    pages: ["/dashboard/frageboegen"],
    words: "Formular Website WordPress Konfigurator",
    parts: [
      {
        title: "Einen Fragebogen bauen",
        steps: [
          "Tragen Sie unter „Einstellungen“ → „Fragebögen“ die Adresse Ihrer Datenschutzseite ein.",
          "Klicken Sie auf „Neuer Fragebogen“ und wählen Sie eine Vorlage.",
          "Ändern Sie links die Fragen. Rechts sehen Sie gleich, wie es aussieht.",
          "Klicken Sie auf „Veröffentlichen“. Vorher ist nichts online.",
        ],
      },
      {
        title: "Auf Ihrer Website",
        feature: "questionnaireEmbed",
        text: [
          "Unter „Adresse & Website“ steht der Code zum Kopieren, mit Anleitung für WordPress, Wix, Webflow und Jimdo.",
        ],
      },
    ],
  },

  // --- Offers and money
  {
    key: "angebote",
    title: "Angebote",
    short: "Angebote schreiben, freigeben und verfolgen.",
    group: "money",
    allowed: (viewer) => viewer.canSeePrices,
    feature: "offers",
    pages: ["/dashboard/angebote", `${PROJECT}/angebot`],
    words: "Preis Kalkulation Zusage PDF Richtwert",
    parts: [
      {
        title: "Ein Angebot schreiben",
        steps: [
          "Klicken Sie im Projekt auf „Angebot“ → „Angebot kalkulieren“.",
          "Prüfen Sie die Angaben. Rechts sehen Sie sofort den Preis und was noch fehlt.",
          "Klicken Sie auf „Angebot anlegen“. Danach ändern Sie Zeilen und Texte.",
          "„Ansehen und freigeben“ zeigt, was der Kunde sieht. „Freigeben und senden“ schickt ihm die E-Mail.",
        ],
      },
      {
        title: "Danach",
        text: [
          "Ein gesendetes Angebot ändert sich nicht mehr. Unter „Mehr“ gibt es „Neue Fassung schreiben“.",
          "Sagt der Kunde am Telefon zu, klicken Sie auf „Zusage eintragen“.",
          "Alle offenen Angebote stehen im Menü unter „Angebote“.",
        ],
      },
    ],
  },
  {
    key: "partner",
    title: "Partner und Preise",
    short: "Händler, Artikel und die eigenen Kalkulationswerte.",
    group: "money",
    allowed: (viewer) => viewer.canManageOffers,
    feature: "dealers",
    pages: ["/dashboard/partner"],
    words: "Händler Einkaufspreis Artikel Preisliste CSV Aufschlag",
    parts: [
      {
        title: "Die vier Bereiche",
        text: [
          "„Partner“: Händler und Subfirmen.",
          "„Artikel“: alles mit Einkaufspreis. Alte und fehlende Preise sind markiert.",
          "„Preise einlesen“: eine Preisliste als Datei oder aus Excel. Übernommen wird erst mit dem letzten Knopf.",
          "„Kalkulationswerte“: Montagepreise, Fahrt, Aufschläge und Stundensatz.",
        ],
      },
      {
        title: "Preise bei Händlern anfragen",
        feature: "materialRequests",
        text: [
          "Im Projekt unter „Angebot“ → „Preise bei Händlern“ → „Händler anfragen“. Der Name des Kunden geht nicht mit.",
          "Kommt die Antwort, klicken Sie auf „Antwort eintragen“.",
        ],
      },
    ],
  },
  {
    key: "abschluss",
    title: "Projekt abschließen und verrechnen",
    short: "Vom letzten Schritt bis zur Rechnung.",
    group: "money",
    allowed: (viewer) => viewer.canSeePrices,
    feature: "projectClosing",
    pages: [`${PROJECT}/abschluss`],
    words: "Rechnung Nachkalkulation Schlussrechnung Storno",
    parts: [
      {
        title: "Abschließen",
        text: [
          "Im Projekt: „Mehr“ → „Projekt abschließen“. Oben steht, was noch fehlt.",
          "„Angebot gegen Leistung“ zeigt, was anders war als im Angebot. Sie entscheiden, was in die Rechnung kommt.",
        ],
      },
      {
        title: "Rechnung",
        feature: "invoiceDrafts",
        steps: [
          "Klicken Sie auf „Rechnungsentwurf anlegen“.",
          "„Ansehen und freigeben“ sagt, was noch fehlt.",
          "Mit „Rechnung freigeben“ bekommt sie ihre Nummer. Danach ändert sie sich nicht mehr.",
        ],
      },
      {
        title: "Ein Fehler in der Rechnung",
        feature: "invoiceDrafts",
        text: [
          "Klicken Sie auf „Mehr“ → „Stornieren“ und dann auf „Neue Rechnung daraus“.",
        ],
      },
    ],
  },
  {
    key: "zahlungen",
    title: "Zahlungen",
    short: "Wer bezahlt hat, und wer noch nicht.",
    group: "money",
    allowed: (viewer) => viewer.canSeePrices,
    feature: "paymentTracking",
    pages: ["/dashboard/zahlungen"],
    words: "Kontoauszug Mahnung überfällig bezahlt QR-Code Bank",
    parts: [
      {
        title: "Eine Zahlung eintragen",
        text: [
          "Klicken Sie bei der Rechnung auf „Zahlung eintragen“. Das geht auch für einen Teil.",
          "Mit „Kontoauszug einlesen“ schlägt das Dashboard vor, welcher Eingang zu welcher Rechnung gehört. Eingetragen wird nur, was Sie ankreuzen.",
        ],
      },
      {
        title: "Jemand zahlt nicht",
        text: [
          "Bei einer überfälligen Rechnung steht ein Vorschlag für eine Erinnerung, später für eine Mahnung. Hinaus geht sie erst nach Ihrem Klick.",
        ],
      },
    ],
  },
  {
    key: "auswertung",
    title: "Auswertung und Prüfliste",
    short: "Zahlen im Überblick, und was liegen geblieben ist.",
    group: "money",
    allowed: (viewer) => viewer.canManageOffers,
    pages: ["/dashboard/auswertung", "/dashboard/pruefliste"],
    words: "Umsatz Trefferquote Statistik Excel vergessen",
    parts: [
      {
        title: "Auswertung",
        feature: "evaluation",
        text: [
          "Oben wählen Sie den Zeitraum und womit Sie vergleichen. „So gezählt“ erklärt jede Zahl.",
          "„Für Excel speichern“ gibt Ihnen alle Zahlen als Datei.",
        ],
      },
      {
        title: "Prüfliste",
        feature: "weeklyCheck",
        text: [
          "Sie zeigt Anfragen ohne Schritt, Angebote, die bald ablaufen, und Projekte, bei denen lange nichts passiert ist.",
          "„Erledigt“ blendet einen Punkt aus, bis sich etwas ändert.",
        ],
      },
    ],
  },
  {
    key: "eingangsrechnungen",
    title: "Rechnungen von Subfirmen",
    short: "Prüfen, freigeben und als bezahlt eintragen.",
    group: "money",
    allowed: (viewer) => viewer.canSeePrices,
    feature: "settlements",
    pages: ["/dashboard/eingangsrechnungen"],
    words: "Subfirma Eingangsrechnung Rückfrage bezahlen",
    parts: [
      {
        title: "Eine Rechnung ist da",
        text: [
          "Sie steht unter „Verwaltung“ → „Eingangsrechnungen“. Bei Fragen klicken Sie auf „Rückfrage stellen“, sonst auf „Freigeben“.",
          "Überwiesen wird im Dashboard nichts. Nach dem Überweisen tragen Sie den Tag ein.",
        ],
      },
    ],
  },
  {
    key: "subfirmen",
    title: "Zusammenarbeit mit anderen Firmen",
    short: "Aufträge annehmen, und Projekte, in denen Sie Kunde sind.",
    group: "projects",
    allowed: (viewer) => !isCustomer(viewer),
    pages: ["/dashboard/auftraege", "/dashboard/meine-projekte"],
    words: "Subfirma Auftrag annehmen Verfügbarkeit Bauträger",
    parts: [
      {
        title: "Sie haben einen Auftrag bekommen",
        feature: "guestCompanies",
        text: [
          "Er steht im Menü unter „Aufträge“. Dort nehmen Sie ihn an oder lehnen ab und teilen Ihre Leute ein.",
          "Sie sehen nur dieses eine Projekt der anderen Firma.",
        ],
      },
      {
        title: "Eine andere Firma arbeitet für Sie",
        feature: "businessCustomers",
        text: [
          "Unter „Projekte bei anderen Firmen“ stehen alle Projekte, in denen Ihre Firma der Kunde ist.",
        ],
      },
    ],
  },

  // --- The company
  {
    key: "einstellungen",
    title: "Einstellungen",
    short: "Funktionen einschalten und Firmendaten eintragen.",
    group: "company",
    allowed: isAdmin,
    pages: ["/dashboard/einstellungen", "/dashboard/protokoll"],
    words: "Funktionen Logo Farben Firmendaten Protokoll Schalter",
    parts: [
      {
        title: "Wo sie sind",
        text: [
          "Klicken Sie auf „Verwaltung“ → „Einstellungen“. Links wählen Sie den Bereich, am Handy oben bei „Bereich“.",
        ],
      },
      {
        title: "Funktionen",
        text: [
          "Hier schalten Sie ein und aus, was das Dashboard kann. Beim Ausschalten geht nichts verloren.",
        ],
      },
      {
        title: "Firmendaten",
        text: [
          "Sie stehen im Kopf und in der Fußzeile von PDFs. Füllen Sie sie aus, bevor Sie das erste Angebot schreiben.",
        ],
      },
      {
        title: "Wer hat was geändert?",
        text: [
          "Das steht unter „Verwaltung“ → „Änderungsprotokoll“, mit dem Stand davor und danach.",
        ],
      },
    ],
  },
  {
    key: "mitarbeiter",
    title: "Personen in Ihrer Firma",
    short: "Mitarbeiter einladen, Rechte ändern und entfernen.",
    group: "company",
    allowed: isAdmin,
    feature: "companies",
    pages: [
      "/dashboard/einstellungen/personen",
      "/dashboard/einstellungen/rollen",
    ],
    words: "Mitarbeiter Administrator Rolle Einladung entfernen",
    parts: [
      {
        title: "Jemanden einladen",
        steps: [
          "Öffnen Sie „Einstellungen“ → „Personen“.",
          "Tragen Sie die E-Mail-Adresse ein und wählen Sie, was die Person darf.",
          "Die Person bekommt eine E-Mail mit einem Link und legt damit ihr Konto an.",
        ],
      },
      {
        title: "Jemand geht",
        text: [
          "Entfernen Sie die Person auf derselben Seite. Sie sieht sofort nichts mehr. Ihre Beiträge bleiben.",
          "Ein Administrator bleibt immer übrig.",
        ],
      },
      {
        title: "Eigene Rollen",
        feature: "ownRoles",
        text: [
          "Unter „Rollen“ geben Sie Rechten, die zusammengehören, einen Namen. Ändern Sie die Rolle, gilt es für alle, die sie haben.",
        ],
      },
    ],
  },
  {
    key: "anpassen",
    title: "Das Dashboard anpassen",
    short: "Menü, eigene Felder, Texte und Regeln.",
    group: "company",
    allowed: isAdmin,
    pages: [
      "/dashboard/einstellungen/menue",
      "/dashboard/einstellungen/felder",
      "/dashboard/einstellungen/texte",
      "/dashboard/einstellungen/regeln",
      "/dashboard/einstellungen/verlauf",
    ],
    words: "Menü Startseite Felder Texte Regeln Automatik Verlauf",
    parts: [
      {
        title: "So geht es überall",
        text: [
          "Links ändern Sie, rechts sehen Sie, wie es aussieht. Nichts gilt vor „Speichern“.",
          "„Auf Standard zurücksetzen“ bringt den Anfang zurück.",
        ],
      },
      {
        title: "Menü und Startseite",
        feature: "menuEditor",
        text: [
          "Hier verschieben Sie Punkte, benennen sie um oder blenden sie für eine Rolle aus.",
        ],
      },
      {
        title: "Eigene Felder",
        feature: "ownFields",
        text: [
          "Das sind Angaben, die Ihnen bei Projekten, Schritten oder Aufgaben fehlen. Sie bestimmen, wer sie sieht.",
        ],
      },
      {
        title: "Texte",
        feature: "mailTexts",
        text: [
          "Was in E-Mails, Angeboten und Rechnungen steht. Mit „Testmail an mich“ sehen Sie es im eigenen Postfach.",
        ],
      },
      {
        title: "Regeln",
        feature: "automations",
        text: [
          "„Wenn das passiert, mach das.“ Klicken Sie zuerst auf „Ausprobieren“ und schalten Sie die Regel erst dann ein.",
        ],
      },
    ],
  },
  {
    key: "ablaeufe",
    title: "Abläufe",
    short: "Was sich bei jedem Projekt wiederholt, läuft von selbst.",
    group: "company",
    allowed: isAdmin,
    feature: "processes",
    pages: ["/dashboard/einstellungen/ablaeufe"],
    words:
      "Automatik Workflow erinnern nachfassen Zustimmung Probelauf Webhook",
    parts: [
      {
        title: "Einen Ablauf einrichten",
        steps: [
          "Wählen Sie unter „Einstellungen“ → „Abläufe“ bei „Neuer Ablauf“ eine Vorlage, zum Beispiel „Kunde meldet sich nicht“.",
          "Lesen Sie ihn von oben nach unten. Ein Klick auf einen Baustein ändert ihn, das „+“ dazwischen fügt einen ein.",
          "Spielen Sie ihn bei „Probelauf“ mit einem echten Projekt durch. Dabei wird nichts gesendet und nichts geändert.",
          "Schalten Sie ihn ein und klicken Sie auf „Speichern“.",
        ],
      },
      {
        title: "Warten, verzweigen, fragen",
        text: [
          "Wartet ein Ablauf auf jemanden, steht dort auch, wann es spätestens ohne weitergeht. So bleibt kein Projekt liegen, weil sich niemand meldet.",
          "„Je nachdem“ nimmt den ersten Weg, der passt, sonst den letzten.",
          "Bei „Um Zustimmung fragen“ geht es erst weiter, wenn jemand Ja sagt.",
        ],
      },
      {
        title: "Wenn er nicht weiterkommt",
        text: [
          "Das Büro bekommt eine Mitteilung. Im Projekt steht, woran es liegt, und Sie versuchen es noch einmal oder überspringen den Baustein.",
          "Unter „Protokoll“ steht, was alle Abläufe getan haben. Manches nehmen Sie dort wieder zurück.",
        ],
      },
      {
        title: "Anhalten und ändern",
        text: [
          "„Alle Abläufe anhalten“ stoppt sofort alles, in allen Projekten.",
          "Ändern Sie einen Ablauf, gilt das für neue Projekte. Was schon läuft, läuft so zu Ende, wie es begonnen hat.",
        ],
      },
      {
        title: "Der Assistent als Baustein",
        feature: "processAssistant",
        text: [
          "Sie schreiben in einfachen Worten, was er tun soll, und kreuzen an, was er von selbst darf. Alles andere legt er dem Büro zur Entscheidung vor.",
          "Freigeben, löschen, Rechte, Geld und Unterschriften gehen dort nie. Jeder Durchgang kostet ein wenig; wie viel, steht im Protokoll.",
        ],
      },
      {
        title: "Andere Programme",
        feature: "processWebhooks",
        text: [
          "Ein anderes Programm kann einen Ablauf starten, oder ein Ablauf verständigt ein anderes Programm. Adresse und Schlüssel sehen Sie nur ein Mal, gleich nach dem Erstellen.",
          "Kundendaten gehen nur mit, wenn Sie sie ankreuzen.",
        ],
      },
    ],
  },
  {
    key: "leistungen",
    title: "Leistungen",
    short: "Was Ihre Firma anbietet, mit Fragen, Schritten und Fotos.",
    group: "company",
    allowed: inOffice,
    feature: "services",
    pages: ["/dashboard/einstellungen/leistungen"],
    words: "Photovoltaik Wärmepumpe Klimaanlage Wallbox Speicher Elektro",
    parts: [
      {
        title: "Worum geht es bei einem Projekt?",
        text: [
          "Das steht im Projekt oben unter dem Titel. Ändern können Sie es mit „Mehr“ → „Leistungen ändern“.",
          "Kommt eine Leistung dazu, schlägt das Dashboard die Schritte vor, die noch fehlen. Was schon da ist, bleibt.",
          "Bei „Alle Anfragen“ zeigt der Filter „Leistung“ nur, was Sie gerade brauchen.",
        ],
      },
      {
        title: "Eine Leistung einrichten",
        steps: [
          "Wählen Sie unter „Einstellungen“ → „Leistungen“ bei „Neue Leistung“ einen Anfang, zum Beispiel „Mitgeliefert: Klimaanlage“.",
          "Gehen Sie die Reiter durch und ändern Sie, was bei Ihnen anders ist.",
          "Schalten Sie die Leistung ein und klicken Sie auf „Speichern“.",
        ],
      },
      {
        title: "Angebot und Material",
        text: [
          "Beginnen Sie mit „Angebot kalkulieren“. Für jede Leistung stehen die typischen Positionen schon da, und das Angebot zeigt die Summe je Leistung.",
          "Was eine Position kostet, tragen Sie unter „Partner & Preise“ bei „Typische Positionen je Leistung“ ein. Fehlt ein Preis, sagt das die Kalkulation.",
          "Die Materialliste ist nach Leistungen geordnet und schlägt vor, was üblich ist.",
        ],
      },
      {
        title: "Termin und Dauer",
        text: [
          "Die Stunden aller Leistungen werden zusammengezählt. Beim Planen steht dabei, wie die Dauer zustande kommt.",
          "Kann kein Team alles, schlägt der Kalender vor, wie Sie die Arbeit aufteilen.",
        ],
      },
      {
        title: "Auswertung",
        feature: "evaluation",
        text: [
          "Bei „Leistung“ wählen Sie, ob nur Projekte mit einer Leistung zählen. Mit „Alle Leistungen“ stehen sie nebeneinander.",
        ],
      },
      {
        title: "Ein Fragebogen für mehrere Leistungen",
        feature: "questionnaires",
        text: [
          "Klicken Sie unten auf derselben Seite auf „Fragebogen zusammenstellen“ und wählen Sie die Leistungen. Der Fragebogen fragt zuerst „Was brauchen Sie?“ und danach nur, was dazu gehört.",
          "Er ist ein Entwurf. Online ist er erst, wenn Sie ihn veröffentlichen.",
        ],
      },
    ],
  },
  {
    key: "abo",
    title: "Ihr Abo",
    short: "Paket wählen, zahlen und kündigen.",
    group: "company",
    allowed: (viewer) => isAdminOfCompany(viewer) && !viewer.isInApp,
    feature: "subscriptions",
    pages: ["/dashboard/einstellungen/abo"],
    words: "Paket Preis zahlen kündigen Rechnung Gutschein",
    parts: [
      {
        title: "Paket wählen",
        text: [
          "Unter „Einstellungen“ → „Abo“ stehen die Pakete mit ihrem Preis. Dort wechseln und kündigen Sie auch.",
          "Zahlt eine Firma lange nicht, kann sie nur noch lesen. Gelöscht wird dabei nichts.",
        ],
      },
    ],
  },
  {
    key: "daten",
    title: "Ihre Daten",
    short: "Daten mitnehmen, Hilfe hereinlassen, Firma schließen.",
    group: "company",
    allowed: isAdmin,
    pages: [
      "/dashboard/einstellungen/daten",
      "/dashboard/einstellungen/support",
    ],
    words: "Export Excel Sicherung schließen löschen Zugang für Hilfe",
    parts: [
      {
        title: "Alle Daten mitnehmen",
        feature: "dataExport",
        text: [
          "Unter „Einstellungen“ → „Daten“ klicken Sie auf „Daten zusammenstellen“. Sie bekommen eine E-Mail, sobald alles bereit ist.",
        ],
      },
      {
        title: "SYNERGIE hereinlassen",
        feature: "supportAccess",
        text: [
          "Ohne Ihren Zugang sieht SYNERGIE Ihre Projekte, Kunden und Preise nicht. Unter „Einstellungen“ → „Zugang für Hilfe“ geben Sie ihn für ein paar Tage, und dort beenden Sie ihn auch.",
        ],
      },
      {
        title: "Die Firma schließen",
        feature: "companyClosing",
        text: [
          "Das beantragen Sie unter „Einstellungen“ → „Daten“. Vorher sehen Sie, was gelöscht wird und was bleibt. Eine Zeit lang können Sie es zurücknehmen.",
        ],
      },
    ],
  },
  {
    key: "importieren",
    title: "Listen übernehmen",
    short: "Kunden, Projekte, Artikel und mehr aus einer Datei holen.",
    group: "company",
    allowed: isAdmin,
    feature: "dataImport",
    pages: ["/dashboard/einstellungen/importieren"],
    words: "Import Excel CSV Word ZIP Umzug altes Programm Kundenliste",
    parts: [
      {
        title: "Eine Liste übernehmen",
        steps: [
          "„Einstellungen“ → „Importieren“ öffnen und die Datei hineinziehen. Auch mehrere auf einmal oder ein ZIP.",
          "Nachsehen, ob jede Spalte richtig erkannt ist. Was nicht stimmt, ändern Sie dort.",
          "In der Vorschau sehen Sie, was neu dazukommt, was schon da ist und wo etwas fehlt. Gespeichert ist bis dahin nichts.",
          "Auf „Übernehmen“ klicken. Sie können die Seite schließen, es geht von selbst weiter.",
        ],
      },
      {
        title: "Was dabei nicht geschieht",
        text: [
          "Niemand bekommt eine E-Mail, eine Einladung oder eine Mitteilung, und Ihre Regeln laufen nicht. Was schon dasteht, wird ergänzt, aber nie überschrieben.",
          "Übernommene Rechnungen behalten ihre alte Nummer. Sie lassen sich nicht verschicken, denn das Original liegt in Ihrem früheren Programm. Zahlungen tragen Sie wie immer ein.",
        ],
      },
      {
        title: "Alles wieder zurücknehmen",
        text: [
          "Den Import öffnen und auf „Import zurücknehmen …“ klicken. Weg kommt nur, was er angelegt hat. Womit schon gearbeitet wird, das bleibt, und Sie sehen vorher, was das ist.",
        ],
      },
      {
        title: "PDF und Fotos",
        feature: "dataImportReading",
        text: [
          "Claude kann auch Listen auf Papier lesen. Vorher sehen Sie, was das etwa kostet, und danach zu jedem Eintrag, wo er stand. Bitte vergleichen Sie, bevor Sie übernehmen.",
        ],
      },
      {
        title: "Mit dem Assistenten",
        feature: "dashboardAssistant",
        text: [
          "Geben Sie ihm die Datei und schreiben Sie „Übernimm diese Liste“. Er erkennt, was darin steht, und legt Ihnen eine Karte mit den Zahlen vor.",
        ],
      },
    ],
  },
  {
    key: "website",
    title: "Energieberater und PV-Konfigurator",
    short: "Was Besucher auf der Website ausrechnen können.",
    group: "company",
    allowed: (viewer) => viewer.isOperator && viewer.canManageOffers,
    pages: ["/dashboard/foerderungen", "/dashboard/pv-preise"],
    words: "Förderung Wärmepumpe Speicher Strompreis Website",
    parts: [
      {
        title: "Energieberater",
        feature: "adviser",
        text: [
          "Die Energiepreise stehen beim Schalter „Berater“. Ändern Sie einen Preis, tragen Sie auch Quelle und Stand ein.",
        ],
      },
      {
        title: "Förderungen",
        feature: "fundingInfo",
        text: [
          "Tragen Sie nur ein, was Sie bei der Förderstelle nachgesehen haben. Auf der Website erscheint nur Freigegebenes, und nach der Frist verschwindet es von selbst.",
        ],
      },
      {
        title: "PV-Konfigurator",
        feature: "pvConfigurator",
        text: [
          "Die Preise stehen rechts oben im Menü neben Ihrem Bild unter „Preise im PV-Konfigurator“.",
        ],
      },
    ],
  },
  {
    key: "betreiber",
    title: "Firmen betreuen",
    short: "Firmen anlegen, Fragen beantworten und Neuigkeiten schreiben.",
    group: "company",
    allowed: isOperatorAdmin,
    feature: "companies",
    pages: ["/dashboard/betreiber"],
    words: "Betreiber Firmen Abos Umsatz Rechtliches Neuigkeiten",
    parts: [
      {
        title: "Firmen",
        text: [
          "Mit „Neue Firma“ legen Sie eine an. Die erste Person bekommt eine Einladung und richtet den Rest selbst ein.",
          "Von jeder Firma sehen Sie nur Zahlen, nie Inhalte.",
        ],
      },
      {
        title: "Fragen der Firmen",
        feature: "helpRequests",
        text: [
          "Sie stehen unter „Hilfe“, die offenen zuerst. Ihre Antwort bekommt die Person auch per E-Mail.",
          "Hat die Firma Zugang gegeben, steht das bei der Frage. Mit „In diesen Bereich wechseln“ kommen Sie gleich zur richtigen Seite.",
        ],
      },
      {
        title: "Neuigkeiten",
        feature: "news",
        text: [
          "Was Sie unter „Neuigkeiten“ veröffentlichen, sehen alle, die im Dashboard arbeiten, auch in den anderen Firmen.",
        ],
      },
    ],
  },
];

type IsOn = (feature: FeatureKey) => boolean;

/** The parts whose function is switched on. */
export const partsOf = (topic: HelpTopic, isOn: IsOn): HelpPart[] =>
  topic.parts.filter(({ feature }) => !feature || isOn(feature));

/** What this person can use, in the order of the list. */
export const helpTopics = (viewer: Viewer, isOn: IsOn): HelpTopic[] =>
  HELP_TOPICS.filter(
    (topic) =>
      topic.allowed(viewer) &&
      (!topic.feature || isOn(topic.feature)) &&
      partsOf(topic, isOn).length > 0
  );

/** Everything of a topic that is written there, for the search. */
export const textOf = (
  topic: HelpTopic,
  isOn: IsOn,
  t: Translate = asWritten
): string[] =>
  [
    topic.title,
    topic.short,
    topic.words ?? "",
    ...partsOf(topic, isOn).flatMap(({ title, steps = [], text = [] }) => [
      title,
      ...steps,
      ...text,
    ]),
  ].map((text) => t(text));

/** How well a page fits an address: the number of parts, 0 if not at all. */
function fit(page: string, path: string): number {
  const wanted = page.split("/").filter(Boolean);
  const parts = path.split("/").filter(Boolean);
  // „/dashboard“ is the start, not everything below it.
  if (wanted.length === 1 && parts.length > 1) return 0;
  return wanted.every(
    (part, index) => part === parts[index] || (part === "*" && !!parts[index])
  )
    ? wanted.length
    : 0;
}

/** The topic for „?“ on a page; null leads to the list. */
export function topicFor(
  path: string,
  viewer: Viewer,
  isOn: IsOn
): HelpTopic | null {
  let best: { topic: HelpTopic; score: number } | null = null;
  for (const topic of helpTopics(viewer, isOn)) {
    const score = Math.max(...topic.pages.map((page) => fit(page, path)));
    if (score > (best?.score ?? 0)) best = { topic, score };
  }
  return best?.topic ?? null;
}

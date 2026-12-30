/**
 * The classic SYNERGIE process as a Vorlage: steps and tasks as they stand
 * in the process sheet, the same for every order. Offered next to the
 * standard one, never picked by itself. Rules for the texts: stepTemplates.ts.
 */
import type { TemplateDefinition } from "./templateDefinition";

const NOTHING_TO_DO = "Sie müssen gerade nichts tun.";

export const CLASSIC_TEMPLATE: TemplateDefinition = {
  key: "klassisch",
  name: "Klassischer Ablauf",
  description:
    "Alle Schritte und Aufgaben aus der Prozessliste, bei jedem Auftrag gleich.",
  isStandard: false,
  steps: [
    {
      key: "anfrage-bearbeiten",
      title: "Anfrage bearbeiten",
      phase: 0,
      meaning: "Wir prüfen die Anfrage und nehmen Kontakt auf.",
      customer: `${NOTHING_TO_DO} Wir melden uns bei Ihnen.`,
      informCustomer: false,
      tasks: [
        { title: "Daten in System aufnehmen" },
        { title: "Persönlichen Kontakt aufnehmen" },
        { title: "Angebotsunterstützende Vorbereitung" },
        { title: "Richtangebot senden, wenn sinnvoll" },
        {
          title:
            "Leitfaden für Besichtigung und Anfrageprozess zusenden, Besichtigungstermin senden",
        },
      ],
    },
    {
      key: "detail-besichtigung",
      title: "Detail-Besichtigung",
      phase: 1,
      meaning: "Wir sehen uns den Montageort an und besprechen die Wünsche.",
      customer: "Wir vereinbaren mit Ihnen einen Termin.",
      informCustomer: false,
      tasks: [
        {
          title:
            "Beraten: örtliche Gegebenheiten, derzeitige Energietechnik und Kundenwünsche",
        },
        { title: "Komposition der Komponenten" },
        { title: "Besichtigungs-Unterlagen erstellen und ablegen" },
        {
          title:
            "Montageort und Kabelwege bis zur AC-Seite prüfen, falls bei der Erstbesichtigung unklar",
        },
      ],
    },
    {
      key: "detail-angebot",
      title: "Detail-Angebot",
      phase: 1,
      meaning: "Wir stellen das Angebot zusammen und besprechen es.",
      customer:
        "Sobald Sie das Angebot haben: Bitte prüfen Sie es und melden Sie sich bei Fragen.",
      informCustomer: true,
      tasks: [
        { title: "Angebot für AC und DC einholen" },
        { title: "Angebot für Material einholen" },
        { title: "Angebotsdokument erstellen" },
        { title: "Angebot versenden und besprechen" },
      ],
    },
    {
      key: "auftragsannahme",
      title: "Auftragsannahme",
      phase: 1,
      meaning:
        "Wir bestätigen den Auftrag und kümmern uns um Unterlagen und Anträge.",
      customer: "Bitte schicken Sie uns Unterlagen, wenn wir danach fragen.",
      informCustomer: true,
      tasks: [
        { title: "Auftragsbestätigung an den Kunden" },
        { title: "Erforderliche Dokumente an jeden Beteiligten übergeben" },
        { title: "Einspeiseverträge ermitteln" },
        { title: "Förderantrag erstellen" },
        { title: "Behördengänge, wenn erforderlich" },
        { title: "Netzantrag einreichen" },
      ],
    },
    {
      key: "planung",
      title: "Planung",
      phase: 2,
      meaning: "Wir planen die Anlage und die Montage im Detail.",
      customer: NOTHING_TO_DO,
      informCustomer: false,
      tasks: [
        {
          title:
            "Materialliste, Arbeitsanweisung und Checklisten für alle Beteiligten",
        },
        { title: "Belegungs- und Stringplan erstellen" },
        { title: "Statikplan der Unterkonstruktion, wenn erforderlich" },
        {
          title:
            "Baueinteilung vorplanen, Arbeitsanweisung erstellen und senden, Kunden informieren",
        },
        {
          title:
            "Material reservieren, bestellen erst mit Netzgenehmigung und vollständiger Liste",
        },
      ],
    },
    {
      key: "materialbeschaffung",
      title: "Materialbeschaffung",
      phase: 2,
      meaning: "Wir besorgen das Material.",
      customer: NOTHING_TO_DO,
      informCustomer: false,
      tasks: [
        {
          title:
            "Module, Wechselrichter, Batteriespeicher und Überspannungsschutz bestellen",
        },
        { title: "Kleinmaterial und Unterkonstruktion bestellen" },
        {
          title: "Weiteres Zubehör bestellen oder abholen, wenn erforderlich",
        },
      ],
    },
    {
      key: "lager",
      title: "Lager",
      phase: 2,
      meaning: "Wir bereiten das Material vor.",
      customer: NOTHING_TO_DO,
      informCustomer: false,
      tasks: [
        { title: "Material entgegennehmen" },
        { title: "Material ablegen und zuordnen" },
        { title: "Material für den Auftrag vorbereiten" },
      ],
    },
    {
      key: "baustellen-koordination",
      title: "Baustellen-Koordination",
      phase: 2,
      meaning: "Wir stimmen den Montagetermin ab und teilen das Team ein.",
      customer: "Wir stimmen den Termin mit Ihnen ab.",
      informCustomer: false,
      tasks: [
        {
          title:
            "Arbeitsanweisung 1–2 Wochen davor erneut zusenden, Montage planen",
        },
        {
          title:
            "Bauteam und Supervisor zuteilen, Termin mit dem Kunden abstimmen",
        },
        { title: "Material vom Lager abholen" },
      ],
    },
    {
      key: "montage-durchfuehren",
      title: "Montage durchführen",
      phase: 3,
      meaning: "Das Team montiert die Anlage vor Ort.",
      customer: "Bitte sorgen Sie dafür, dass das Team Zugang hat.",
      informCustomer: true,
      tasks: [
        { title: "Dach vermessen, Kabelweg prüfen" },
        { title: "Aufstellungsort für Wechselrichter und Speicher prüfen" },
        {
          title: "Unterkonstruktion montieren, kontrollieren, Fotos senden",
          needsPhoto: true,
        },
        { title: "Kabelweg montieren, Fotos senden", needsPhoto: true },
        { title: "Detailkontrolle" },
        { title: "Paneele montieren" },
        { title: "Strings messen, Fotos senden", needsPhoto: true },
        {
          title:
            "Wechselrichter, Speicher und Überspannungsbox montieren, Fotos senden",
          needsPhoto: true,
        },
        { title: "Anschluss" },
        {
          title:
            "Übergabe der Anlage an den Kunden und der Dokumentation an das Büro",
        },
      ],
    },
    {
      key: "nacharbeit",
      title: "Nacharbeit",
      phase: 4,
      meaning:
        "Wir prüfen die Anlage, nehmen sie in Betrieb und übergeben die Unterlagen.",
      customer: "Sie bekommen von uns die Unterlagen zur Anlage.",
      informCustomer: false,
      tasks: [
        { title: "Überprüfung der Installation, Prüfbefund" },
        { title: "Inbetriebnahme" },
        { title: "Fertigmeldung an den Netzbetreiber" },
        {
          title:
            "Abschlussmappe übergeben: Datenblätter, Planungsunterlagen, Prüfbefund, Fertigstellungsmeldung",
        },
        { title: "Einspeisevertrag abschließen" },
        { title: "Technischer Kundenservice" },
      ],
    },
    {
      key: "ausgangsrechnung",
      title: "Ausgangsrechnung",
      phase: 4,
      meaning: "Wir stellen die Rechnung.",
      customer: "Wir schicken Ihnen die Rechnung.",
      informCustomer: false,
      tasks: [{ title: "Ausgangsrechnung erstellen und versenden" }],
    },
    // Not a line of the sheet: the dashboard counts an order as done once
    // it stands at this step.
    {
      key: "abgeschlossen",
      title: "Abgeschlossen",
      phase: 4,
      meaning: "Der Auftrag ist fertig.",
      customer: "Vielen Dank. Bei Fragen sind wir weiter für Sie da.",
      informCustomer: true,
      tasks: [],
    },
  ],
};

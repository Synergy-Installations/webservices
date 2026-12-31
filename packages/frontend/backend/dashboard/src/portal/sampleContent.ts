/**
 * The invented project a new company can look around in. Everybody and
 * everything in it is made up. Pure.
 */

export const SAMPLE_TITLE = "Beispiel: Photovoltaik für Familie Muster";

export const SAMPLE_CUSTOMER = {
  firstName: "Erika",
  lastName: "Muster",
  phone: "",
  address: "Musterweg 1, 1010 Musterstadt",
  services: ["Paneele", "Wechselrichter"],
  note: "Das ist ein Beispiel. Sie können hier alles ausprobieren, es geht nichts hinaus.",
  source: "other",
} as const;

export interface SampleStep {
  title: string;
  text: string;
  tasks: readonly { title: string; done?: true }[];
  /** Where the project stands. */
  isCurrent?: true;
}

export const SAMPLE_STEPS: readonly SampleStep[] = [
  {
    title: "Anfrage prüfen",
    text: "Was möchte die Kundin, und passt es auf das Dach?",
    tasks: [
      { title: "Fotos vom Dach ansehen", done: true },
      { title: "Kundin anrufen", done: true },
    ],
  },
  {
    title: "Angebot erstellen",
    text: "Material und Arbeit zusammenstellen.",
    tasks: [{ title: "Angebot mit der Kundin besprechen", done: true }],
  },
  {
    title: "Montage",
    text: "Haken Sie eine Aufgabe ab: Alle, die mitarbeiten, sehen es gleich.",
    tasks: [
      { title: "Gerüst aufstellen", done: true },
      { title: "Paneele montieren" },
      { title: "Wechselrichter anschließen" },
    ],
    isCurrent: true,
  },
  {
    title: "Übergabe",
    text: "Anlage erklären und Unterlagen übergeben.",
    tasks: [{ title: "Unterlagen in den Ordner legen" }],
  },
];

export const SAMPLE_CHAT = {
  title: "Team",
  messages: [
    "Willkommen im Beispielprojekt! Hier schreiben sich alle, die am Projekt arbeiten.",
    "Probieren Sie es aus: Eine Nachricht von hier geht an niemanden hinaus.",
  ],
} as const;

export const SAMPLE_FOLDER = {
  title: "Unterlagen",
  description: "Pläne, Fotos und alles, was das Team braucht.",
} as const;

/** The points of „So geht’s los“. Pure, also for the browser. */

export const START_STEPS = {
  look: {
    name: "Logo und Farbe wählen",
    href: "/dashboard/einstellungen/firma",
  },
  people: {
    name: "Leute einladen",
    href: "/dashboard/einstellungen/personen",
  },
  project: { name: "Erstes Projekt anlegen", href: "/dashboard?neu=1" },
  import: {
    name: "Vorhandene Listen mitbringen",
    href: "/dashboard/einstellungen/importieren",
  },
  plan: { name: "Paket wählen", href: "/dashboard/einstellungen/abo" },
} as const;
export type StartStep = keyof typeof START_STEPS;

export interface StartList {
  /** Only the points that make sense here. */
  done: Partial<Record<StartStep, boolean>>;
  /** The sample project, while it is there. */
  sampleId: string | null;
  isDismissed: boolean;
}

export const startSteps = ({ done }: Pick<StartList, "done">) =>
  (Object.keys(START_STEPS) as StartStep[]).flatMap((key) =>
    done[key] === undefined
      ? []
      : [{ key, ...START_STEPS[key], isDone: !!done[key] }]
  );

export const isStartOver = (list: Pick<StartList, "done">): boolean =>
  startSteps(list).every(({ isDone }) => isDone);

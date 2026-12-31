/** The one mail a day about steps that are due — pure. */
import { formatDay } from "../../../platform/inputs";
import type { MailContent } from "./invitationMail";
import { buildDashboardMail, buildOwnMail, type OwnText } from "./mailLayout";

export interface ReminderItem {
  /** Name of the Anfrage, as on top of its page. */
  projectName: string;
  stepTitle: string;
  /** "YYYY-MM-DD" */
  dueDate: string;
  isOverdue: boolean;
  url: string;
}

/** In a mail at most this many; the rest is on the page. */
export const MAX_REMINDER_ITEMS = 20;

export function stepReminderMail(
  input: {
    name: string;
    items: readonly ReminderItem[];
    dashboardUrl: string;
  },
  own?: OwnText | null
): MailContent {
  const { items } = input;
  const late = items.filter((item) => item.isOverdue).length;
  const count = items.length === 1 ? "1 Schritt" : `${items.length} Schritte`;
  const shown = items.slice(0, MAX_REMINDER_ITEMS);
  const state = late
    ? `${count} zu erledigen, ${late} überfällig`
    : `${count} zu erledigen`;
  const list = [
    ...shown.map((item) =>
      [
        `${item.stepTitle} (${item.projectName})`,
        item.isOverdue
          ? `Überfällig seit ${formatDay(item.dueDate)}`
          : `Fällig am ${formatDay(item.dueDate)}`,
        item.url,
      ].join("\n")
    ),
    ...(items.length > shown.length
      ? [`Und ${items.length - shown.length} weitere im Dashboard.`]
      : []),
  ];
  const fixed = {
    button: { label: "Meine Aufgaben ansehen", url: input.dashboardUrl },
    footer:
      "Diese E-Mail kommt höchstens einmal am Tag, solange etwas offen ist.",
  };
  if (own) {
    return buildOwnMail(
      own,
      {
        "empfaenger.name": input.name,
        "aufgaben.stand": state,
        "aufgaben.liste": list.join("\n\n"),
      },
      fixed
    );
  }
  return buildDashboardMail({
    subject: state,
    name: input.name,
    paragraphs: ["das steht bei Ihnen an:", ...list],
    ...fixed,
  });
}

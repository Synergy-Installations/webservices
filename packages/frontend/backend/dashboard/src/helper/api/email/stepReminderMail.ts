/** The one mail a day about steps that are due — pure. */
import { formatDay } from "../../../platform/inputs";
import type { MailContent } from "./invitationMail";
import {
  buildDashboardMail,
  buildOwnMail,
  GERMAN,
  type MailWords,
  type OwnText,
  typed,
} from "./mailLayout";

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

interface ReminderInput {
  name: string;
  items: readonly ReminderItem[];
  dashboardUrl: string;
}

function reminderWords(
  { items, dashboardUrl }: ReminderInput,
  { t, link }: MailWords
) {
  const late = items.filter((item) => item.isOverdue).length;
  const shown = items.slice(0, MAX_REMINDER_ITEMS);
  const isOne = items.length === 1;
  const count = items.length;
  const state = t(
    late
      ? `${count} ${isOne ? "Schritt" : "Schritte"} zu erledigen, ${late} überfällig`
      : `${count} ${isOne ? "Schritt" : "Schritte"} zu erledigen`
  );
  const list = [
    ...shown.map((item) =>
      [
        `${item.stepTitle} (${item.projectName})`,
        t(
          item.isOverdue
            ? `Überfällig seit ${formatDay(item.dueDate)}`
            : `Fällig am ${formatDay(item.dueDate)}`
        ),
        link(item.url),
      ].join("\n")
    ),
    ...(items.length > shown.length
      ? [t(`Und ${items.length - shown.length} weitere im Dashboard.`)]
      : []),
  ];
  const fixed = {
    button: { label: "Meine Aufgaben ansehen", url: dashboardUrl },
    footer:
      "Diese E-Mail kommt höchstens einmal am Tag, solange etwas offen ist.",
  };
  return { state, list, fixed };
}

export function stepReminderMail(
  input: ReminderInput,
  own?: OwnText | null
): MailContent {
  if (own) {
    const { state, list, fixed } = reminderWords(input, GERMAN);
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
  return buildDashboardMail((words) => {
    const { state, list, fixed } = reminderWords(input, words);
    return {
      subject: state,
      name: input.name,
      paragraphs: ["das steht bei Ihnen an:", ...list.map(typed)],
      ...fixed,
    };
  });
}

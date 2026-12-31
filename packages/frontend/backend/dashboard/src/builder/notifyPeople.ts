/**
 * A short mail to people of the company, for the rules (ruleActions.ts).
 * Server only.
 */
import { buildDashboardMail, typed } from "../helper/api/email/mailLayout";
import { sendDashboardMailEach } from "../helper/api/email/sendDashboardMail";

export async function notifyPeople(input: {
  addresses: readonly string[];
  text: string;
  /** Where it is about. */
  url: string;
  /** „Regel „Nachfassen““ */
  from: string;
}): Promise<boolean> {
  const { addresses, text, url, from } = input;
  const { failed } = await sendDashboardMailEach(
    [...addresses],
    buildDashboardMail({
      subject: typed(text.length > 120 ? `${text.slice(0, 119)} …` : text),
      paragraphs: [typed(text)],
      button: { label: "Im Dashboard ansehen", url },
      footer: `Diese Mitteilung kommt von selbst: ${from}.`,
    })
  );
  return !failed.length;
}

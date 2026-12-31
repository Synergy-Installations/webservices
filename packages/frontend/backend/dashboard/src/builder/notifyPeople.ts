/**
 * A short message to people of the company. Today by mail; the
 * notifications of the dashboard take over here, the rules stay as they are.
 * Server only.
 */
import { buildDashboardMail } from "../helper/api/email/mailLayout";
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
      subject: text.length > 120 ? `${text.slice(0, 119)} …` : text,
      paragraphs: [text],
      button: { label: "Im Dashboard ansehen", url },
      footer: `Diese Mitteilung kommt von selbst: ${from}.`,
    })
  );
  return !failed.length;
}

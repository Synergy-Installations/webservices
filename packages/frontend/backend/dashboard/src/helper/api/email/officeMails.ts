/** Mails of the background jobs to the office — pure. */
import {
  FAILURE_KINDS,
  FailureEntry,
  FailureKind,
} from "../../../closing/failureKinds";
import { CheckEntry, checkCounts } from "../../../closing/weeklyCheck";
import type { MailContent } from "./invitationMail";
import {
  buildDashboardMail,
  buildOwnMail,
  GERMAN,
  type MailWords,
  type OwnText,
  typed,
} from "./mailLayout";
import type { Translate } from "../../../language/translate";

const linkTo = (origin: string, path: string) =>
  `${origin.replace(/\/+$/, "")}/at-AT/dashboard${path}`;

/** Only numbers: names and Anfragen are behind the login. */
export function weeklyCheckMail(
  entries: readonly CheckEntry[],
  origin: string,
  own?: OwnText | null
): MailContent {
  const listed = (t?: Translate) => checkCounts(entries, t).join("\n");
  const fixed = {
    button: { label: "Prüfliste öffnen", url: linkTo(origin, "/pruefliste") },
    footer:
      "Diese E-Mail kommt einmal in der Woche, solange etwas offen ist. Tag und Empfänger stehen in den Einstellungen.",
  };
  if (own) {
    return buildOwnMail(
      own,
      {
        "pruefliste.anzahl":
          entries.length === 1 ? "1 Punkt" : `${entries.length} Punkte`,
        "pruefliste.punkte": listed(),
      },
      fixed
    );
  }
  return buildDashboardMail(({ t }) => ({
    subject:
      entries.length === 1
        ? "Prüfliste: 1 Punkt offen"
        : `Prüfliste: ${entries.length} Punkte offen`,
    paragraphs: [
      "das ist liegen geblieben:",
      typed(listed(t)),
      "Bei jedem Punkt steht, wo er sich erledigen lässt. Sie können ihn auch abhaken oder bis zu einem Tag ausblenden.",
    ],
    ...fixed,
  }));
}

/** In the mail at most this many; the first line has the whole number. */
const MAX_FAILURES = 30;

/** Kind, time and Anfrage – no names, no addresses, no text. */
export function failureReportMail(
  failures: readonly FailureEntry[],
  origin: string,
  own?: OwnText | null
): MailContent {
  const shown = failures.slice(0, MAX_FAILURES);
  const listed = ({ t, link }: MailWords) => {
    const counts = (Object.keys(FAILURE_KINDS) as FailureKind[]).flatMap(
      (kind) => {
        const count = failures.filter((entry) => entry.kind === kind).length;
        return count ? [`${t(FAILURE_KINDS[kind])}: ${count}`] : [];
      }
    );
    return [
      counts.join("\n"),
      shown
        .map(({ kind, submitId, code, at }) =>
          [
            at.toLocaleString("de-AT", {
              timeZone: "Europe/Vienna",
              dateStyle: "short",
              timeStyle: "short",
            }),
            t(FAILURE_KINDS[kind]),
            code,
            submitId && link(linkTo(origin, `/submits/${submitId}`)),
          ]
            .filter(Boolean)
            .join(" · ")
        )
        .join("\n"),
      ...(failures.length > shown.length
        ? [t(`Und ${failures.length - shown.length} weitere.`)]
        : []),
    ];
  };
  const footer =
    "Diese E-Mail kommt höchstens einmal am Tag und nur, wenn etwas war. Der Empfänger steht in den Einstellungen.";
  if (own) {
    return buildOwnMail(
      own,
      {
        "fehler.anzahl":
          failures.length === 1 ? "1 Problem" : `${failures.length} Probleme`,
        "fehler.liste": listed(GERMAN).join("\n\n"),
      },
      { footer }
    );
  }
  return buildDashboardMail((words) => ({
    subject:
      failures.length === 1
        ? "Fehlerbericht: 1 Problem"
        : `Fehlerbericht: ${failures.length} Probleme`,
    paragraphs: [
      "im Hintergrund hat etwas nicht geklappt:",
      ...listed(words).map(typed),
      "Bitte prüfen, ob jemand eine wichtige E-Mail nicht bekommen hat.",
    ],
    footer,
  }));
}

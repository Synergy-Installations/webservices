/** Mails of the background jobs to the office — pure. */
import {
  FAILURE_KINDS,
  FailureEntry,
  FailureKind,
} from "../../../closing/failureKinds";
import { CheckEntry, checkCounts } from "../../../closing/weeklyCheck";
import type { MailContent } from "./invitationMail";
import { buildDashboardMail, buildOwnMail, type OwnText } from "./mailLayout";

const linkTo = (origin: string, path: string) =>
  `${origin.replace(/\/+$/, "")}/at-AT/dashboard${path}`;

/** Only numbers: names and Anfragen are behind the login. */
export function weeklyCheckMail(
  entries: readonly CheckEntry[],
  origin: string,
  own?: OwnText | null
): MailContent {
  const count = entries.length === 1 ? "1 Punkt" : `${entries.length} Punkte`;
  const list = checkCounts(entries).join("\n");
  const fixed = {
    button: { label: "Prüfliste öffnen", url: linkTo(origin, "/pruefliste") },
    footer:
      "Diese E-Mail kommt einmal in der Woche, solange etwas offen ist. Tag und Empfänger stehen in den Einstellungen.",
  };
  if (own) {
    return buildOwnMail(
      own,
      { "pruefliste.anzahl": count, "pruefliste.punkte": list },
      fixed
    );
  }
  return buildDashboardMail({
    subject: `Prüfliste: ${count} offen`,
    paragraphs: [
      "das ist liegen geblieben:",
      list,
      "Bei jedem Punkt steht, wo er sich erledigen lässt. Sie können ihn auch abhaken oder bis zu einem Tag ausblenden.",
    ],
    ...fixed,
  });
}

/** In the mail at most this many; the first line has the whole number. */
const MAX_FAILURES = 30;

/** Kind, time and Anfrage – no names, no addresses, no text. */
export function failureReportMail(
  failures: readonly FailureEntry[],
  origin: string,
  own?: OwnText | null
): MailContent {
  const counts = (Object.keys(FAILURE_KINDS) as FailureKind[]).flatMap(
    (kind) => {
      const count = failures.filter((entry) => entry.kind === kind).length;
      return count ? [`${FAILURE_KINDS[kind]}: ${count}`] : [];
    }
  );
  const shown = failures.slice(0, MAX_FAILURES);
  const count =
    failures.length === 1 ? "1 Problem" : `${failures.length} Probleme`;
  const list = [
    counts.join("\n"),
    shown
      .map(({ kind, submitId, code, at }) =>
        [
          at.toLocaleString("de-AT", {
            timeZone: "Europe/Vienna",
            dateStyle: "short",
            timeStyle: "short",
          }),
          FAILURE_KINDS[kind],
          code,
          submitId && linkTo(origin, `/submits/${submitId}`),
        ]
          .filter(Boolean)
          .join(" · ")
      )
      .join("\n"),
    ...(failures.length > shown.length
      ? [`Und ${failures.length - shown.length} weitere.`]
      : []),
  ];
  const footer =
    "Diese E-Mail kommt höchstens einmal am Tag und nur, wenn etwas war. Der Empfänger steht in den Einstellungen.";
  if (own) {
    return buildOwnMail(
      own,
      { "fehler.anzahl": count, "fehler.liste": list.join("\n\n") },
      { footer }
    );
  }
  return buildDashboardMail({
    subject: `Fehlerbericht: ${count}`,
    paragraphs: [
      "im Hintergrund hat etwas nicht geklappt:",
      ...list,
      "Bitte prüfen, ob jemand eine wichtige E-Mail nicht bekommen hat.",
    ],
    footer,
  });
}

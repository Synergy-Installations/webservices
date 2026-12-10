/**
 * Texts of "Zugriff beantragen" and of the open requests ("Anträge auf
 * Zugriff") on the overview — pure, so they can be tested without React.
 */

/** The answer of GET …/access-request (see OwnAccessRequestResponse). */
export interface OwnRequestState {
  hasAccess: boolean;
  status: "none" | "pending" | "approved" | "rejected";
  requestedAt: string | null;
  decidedAt: string | null;
  canRequest: boolean;
  retryAt: string | null;
}

export interface OwnRequestText {
  tone: "ask" | "waiting" | "declined" | "granted";
  title: string;
  text: string;
  /** Show the form with "Zugriff beantragen". */
  canRequest: boolean;
}

/** "10.12.2026 um 14:30" */
export function formatDateTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = new Intl.DateTimeFormat("de-AT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat("de-AT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
  return `${day} um ${time}`;
}

/** What the person without access sees on the project page. */
export function describeOwnRequest(
  state: OwnRequestState,
  timeZone?: string
): OwnRequestText {
  if (state.hasAccess) {
    return {
      tone: "granted",
      title: "Sie haben jetzt Zugriff",
      text: "Ihr Antrag wurde bestätigt. Sie können das Projekt jetzt öffnen.",
      canRequest: false,
    };
  }
  if (state.status === "pending") {
    const sent = state.requestedAt
      ? `Gesendet am ${formatDateTime(state.requestedAt, timeZone)}. `
      : "";
    return {
      tone: "waiting",
      title: "Ihr Antrag wartet auf Bestätigung",
      text: `${sent}Sie bekommen eine E-Mail, sobald Sie freigeschaltet sind.`,
      canRequest: false,
    };
  }
  if (state.status === "rejected" && !state.canRequest) {
    return {
      tone: "declined",
      title: "Ihr Antrag wurde abgelehnt",
      text: state.retryAt
        ? `Sie können ab ${formatDateTime(state.retryAt, timeZone)} einen neuen Antrag stellen.`
        : "Sie können später einen neuen Antrag stellen.",
      canRequest: false,
    };
  }
  if (state.status === "rejected") {
    return {
      tone: "ask",
      title: "Ihr letzter Antrag wurde abgelehnt",
      text: "Sie können einen neuen Antrag stellen. Schreiben Sie am besten dazu, wer Sie sind und wobei Sie mitarbeiten.",
      canRequest: true,
    };
  }
  return {
    tone: "ask",
    title: "Sie haben keinen Zugriff auf dieses Projekt",
    text:
      state.status === "approved"
        ? "Ihr Zugriff wurde inzwischen entfernt. Sie können ihn neu beantragen."
        : "Beantragen Sie den Zugriff. Wer im Projekt Rechte zuteilt, bekommt eine E-Mail und kann Sie freischalten.",
    canRequest: true,
  };
}

/** "gerade eben", "vor 5 Minuten", "vor 3 Stunden", "vor 2 Tagen" */
export function timeAgo(iso: string, now: Date): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "";
  const minutes = Math.floor((now.getTime() - time) / 60000);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60)
    return minutes === 1 ? "vor 1 Minute" : `vor ${minutes} Minuten`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "vor 1 Stunde" : `vor ${hours} Stunden`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "vor 1 Tag" : `vor ${days} Tagen`;
}

/** Error text of a failed request (RTK Query error), in German. */
export function requestErrorText(error: unknown): string {
  const value = error as { status?: unknown; data?: { error?: unknown } };
  if (typeof value?.data?.error === "string" && value.data.error.trim()) {
    const text = value.data.error.trim();
    // Server texts in English are internal; show a German one instead.
    if (
      !/^(Unauthorized|Forbidden|Not found|Server error|Invalid request)/i.test(
        text
      )
    ) {
      return text;
    }
  }
  if (value?.status === 404) return "Das gibt es nicht mehr.";
  if (value?.status === 403 || value?.status === 401) {
    return "Dafür fehlen Ihnen die Rechte.";
  }
  return "Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.";
}

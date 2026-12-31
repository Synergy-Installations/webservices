/** For Claude, who has no clock: „Donnerstag, 31. Dezember 2026, 14:05“. */
export const nowInVienna = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("de-AT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Vienna",
  }).format(now);

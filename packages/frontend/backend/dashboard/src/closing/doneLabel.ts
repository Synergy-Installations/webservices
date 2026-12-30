/** Step titles that mean the work is over. */
const DONE_PATTERN =
  /\b(abgeschlossen|fertig|erledigt|beendet|storniert|abgesagt|archiv)/i;

export const isDoneStatusLabel = (label: string): boolean =>
  DONE_PATTERN.test(label);

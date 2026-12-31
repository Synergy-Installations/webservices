/** What the PV question of a questionnaire needs from outside. */
export interface PvServer {
  /** Nothing is asked: preview and trial. */
  isTrial: boolean;
}

export const NO_PV: PvServer = { isTrial: true };

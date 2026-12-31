/**
 * How the app for the phone gets its notifications. Not there yet: whoever
 * builds it puts the sending in here and sets `HAS_APP_CHANNEL` (notices.ts)
 * to true. Server only.
 */
import type { Channel } from "./deliver";

/** Throws if it could not be handed over; then nothing else happens. */
export const appChannel: Channel | null = null;

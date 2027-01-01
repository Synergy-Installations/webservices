/**
 * What becomes of the files a visitor uploads in the questionnaire for Claude
 * to read, and what they are told about it. One state (the function
 * `keepQuestionnaireFiles`) decides three things: the notice at the upload,
 * the sentence on the privacy page and the nightly clean-up. What somebody
 * was told counts for their files from then on, whatever the switch says
 * later. Pure, for the browser and the server; the server part is in
 * uploadNoticeStore.ts.
 */
export const UPLOAD_NOTICES = [
  /** Deleted 30 days after the upload at the latest. */
  "30-days",
  /** Kept as long as the Anfrage is there, and deleted with it. */
  "project",
] as const;
export type UploadNotice = (typeof UPLOAD_NOTICES)[number];

/** What a page shows, with the signature of the server that it did. */
export interface ShownNotice {
  notice: UploadNotice;
  proof: string;
}

/**
 * Without an answer of the server: what holds for everybody. Without a proof
 * nothing is kept, so it is true for these files in any case.
 */
export const SAFE_NOTICE: ShownNotice = { notice: "30-days", proof: "" };

/** Name of the consent in the answers of the questionnaire. */
export const CONSENT_KEY = "__legalConsent";

/** Without these two nobody agreed to anything. */
const NEEDED_CONSENTS = ["ai_transfer", "third_party_data"] as const;

const fieldsOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/**
 * Which notice somebody agreed to, as their browser says. Only the proof
 * counts (uploadNoticeStore.ts). Null: nobody agreed, or to none of these.
 */
export function agreedNotice(data: unknown): ShownNotice | null {
  const consent = fieldsOf(
    data instanceof Map ? data.get(CONSENT_KEY) : fieldsOf(data)[CONSENT_KEY]
  );
  const consents = fieldsOf(consent.consents);
  if (NEEDED_CONSENTS.some((key) => consents[key] !== true)) return null;
  const { upload_notice: shown, upload_notice_proof: proof } = consent;
  const notice = UPLOAD_NOTICES.find((known) => known === shown);
  return notice && typeof proof === "string" ? { notice, proof } : null;
}

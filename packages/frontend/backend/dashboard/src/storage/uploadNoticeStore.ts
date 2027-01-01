/**
 * Which notice about uploaded files a page of the company of the frame shows,
 * and which files of a new Anfrage are kept because of it (uploadNotice.ts).
 * The browser only hands back what the server signed, and the switch is asked
 * again when the questionnaire arrives. Server only.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import Submit from "../db/models/submit";
import { dbConnect } from "../db/utils/mongodb";
import { currentCompanyId } from "../platform/companyContext";
import { readFeatures } from "../platform/featureStore";
import { companyRoot } from "./companyFolder";
import { MAX_RETENTION_DAYS } from "./funnelUploadRetention";
import { FUNNEL_SESSION_ID_PATTERN, isFunnelUploadPath } from "./ownFiles";
import { answerFiles } from "./submitFiles";
import {
  agreedNotice,
  SAFE_NOTICE,
  type ShownNotice,
  UPLOAD_NOTICES,
  type UploadNotice,
} from "./uploadNotice";

/**
 * How long a page that is left open counts. Shorter than its files are there
 * anyway, so none is on its way out when it is kept.
 */
const VALID_MS = (MAX_RETENTION_DAYS - 1) * 24 * 60 * 60 * 1000;

/** The page does not wait longer for the database. */
const PATIENCE_MS = 3000;

/** The one that signs uploads: without it there are no files at all. */
const secretOf = (): string => process.env.UPLOAD_TOKEN_SECRET?.trim() ?? "";

/** Only for the company whose page showed it. */
const signatureOf = (notice: UploadNotice, at: number): Buffer =>
  createHmac("sha256", secretOf())
    .update(`upload-notice:${currentCompanyId()}:${notice}:${at}`)
    .digest();

/** What holds for a file that is uploaded now, as stored, not from memory. */
export async function uploadNoticeNow(): Promise<UploadNotice> {
  if (!secretOf()) return SAFE_NOTICE.notice;
  return (await readFeatures()).keepQuestionnaireFiles.active
    ? "project"
    : "30-days";
}

/**
 * For the pages, made for every visit. If the database does not answer, they
 * still open, with the notice that is true without it.
 */
export async function noticeForPage(now = Date.now()): Promise<ShownNotice> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const notice = await Promise.race([
      uploadNoticeNow(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("The database does not answer.")),
          PATIENCE_MS
        );
      }),
    ]);
    if (!secretOf()) return SAFE_NOTICE;
    const signature = signatureOf(notice, now).toString("base64url");
    return { notice, proof: `${notice}.${now}.${signature}` };
  } catch (error) {
    console.error("UPLOAD_NOTICE_NOT_READ", error);
    return SAFE_NOTICE;
  } finally {
    clearTimeout(timer);
  }
}

/** The notice a page of this company really showed, or null. */
export function provenNotice(
  proof: string,
  now = Date.now()
): UploadNotice | null {
  if (!secretOf() || proof.length > 200) return null;
  const [shown, time, signature = ""] = proof.split(".");
  const notice = UPLOAD_NOTICES.find((known) => known === shown);
  const at = Number(time);
  if (!notice || !Number.isSafeInteger(at)) return null;
  const sent = Buffer.from(signature, "base64url");
  const right = signatureOf(notice, at);
  if (sent.length !== right.length || !timingSafeEqual(sent, right)) {
    return null;
  }
  return at <= now + 60_000 && now - at <= VALID_MS ? notice : null;
}

/** „funnel-uploads/<session>/<file>“ of the company of the frame. */
function isOwnUpload(path: string): boolean {
  const root = companyRoot("funnel-uploads", currentCompanyId());
  const [session = ""] = path.startsWith(root)
    ? path.slice(root.length).split("/")
    : [];
  return (
    FUNNEL_SESSION_ID_PATTERN.test(session) &&
    isFunnelUploadPath(path, session, currentCompanyId())
  );
}

/**
 * For a new Anfrage: which of its files stay as long as it does. Only if the
 * page said so, somebody agreed to that, and it is still switched on now.
 * Whatever else was uploaded goes after 30 days at the latest.
 */
export async function uploadsToKeep(
  data: unknown,
  now = Date.now()
): Promise<string[]> {
  const agreed = agreedNotice(data);
  if (agreed?.notice !== "project") return [];
  if (provenNotice(agreed.proof, now) !== "project") return [];
  const paths = answerFiles(data)
    .map(({ filePath }) => filePath.replace(/^\/+/, ""))
    .filter(isOwnUpload);
  if (!paths.length || (await uploadNoticeNow()) !== "project") return [];
  return Array.from(new Set(paths));
}

/** Every file that was promised to stay and whose Anfrage is still there. */
export async function keptUploads(): Promise<Set<string>> {
  await dbConnect();
  const kept = new Set<string>();
  for (const paths of await Submit.find(
    { "keptUploads.0": { $exists: true } },
    "keptUploads"
  ).lean<{ keptUploads?: string[] }[]>()) {
    for (const path of paths.keptUploads ?? []) kept.add(path);
  }
  return kept;
}

/** The text a company wrote for a mail or a paper. Server only. */
import type { OwnText } from "../helper/api/email/mailLayout";
import { companyIdentity } from "../platform/companyIdentity";
import { loadCompany } from "../platform/companyStore";
import { isFeatureOn } from "../platform/featureStore";
import { loadSetup } from "./setupStore";
import { fillLine, plainText, type TextValues } from "./textFormat";
import type { OwnBlocks } from "./textBlocks";
import { standardWords, type TextKey } from "./texts";

/** {{firma.…}}, in every text. */
export async function companyValues(): Promise<Record<string, string>> {
  const [{ name, office }, { phone }] = await Promise.all([
    companyIdentity(),
    loadCompany(),
  ]);
  return {
    "firma.name": name,
    "firma.telefon": phone,
    "firma.mail": office ?? "",
  };
}

/**
 * Null: as in the program, also while „Eigene Texte“ is switched off or if
 * something goes wrong. A mail must not stay away because of its text.
 */
export async function ownText(key: TextKey): Promise<OwnText | null> {
  try {
    if (!(await isFeatureOn("mailTexts"))) return null;
    const words = (await loadSetup("texts")).texts[key];
    return words ? { ...words, common: await companyValues() } : null;
  } catch (error) {
    console.error("OWN_TEXT_NOT_READ", key, error);
    return null;
  }
}

/**
 * For mails that are only written as an own text: the words of the company,
 * else the standard on the page „Eigene Texte“.
 */
export const companyWords = async (key: TextKey): Promise<OwnText> =>
  (await ownText(key)) ?? {
    ...standardWords(key),
    common: await companyValues(),
  };

/** The parts of a paper a company wrote, for textBlocks.ts. */
export async function ownBlocks(keys: readonly TextKey[]): Promise<OwnBlocks> {
  const blocks: OwnBlocks = {};
  for (const key of keys) {
    const own = await ownText(key);
    if (own) blocks[key] = own;
  }
  return blocks;
}

/** What a new offer, invoice or request starts with; null: as in the program. */
export async function ownStart(
  key: TextKey,
  values: TextValues
): Promise<{ subject: string; body: string } | null> {
  const own = await ownText(key);
  if (!own) return null;
  const all = { ...own.common, ...values };
  return {
    subject: fillLine(own.subject, all),
    body: plainText(own.body, all),
  };
}

/**
 * „Rechtliches“ in the database: the operator publishes versions, a company
 * sees and accepts them. Server only; the routes look after the rights and
 * the change log. The texts belong to the operator, what was accepted
 * belongs to the company that did.
 */
import LegalConsentModel, {
  type LegalConsentInterface,
} from "../db/models/legalConsent";
import LegalTextModel, {
  type LegalTextInterface,
} from "../db/models/legalText";
import User from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { listCompanies } from "../platform/companies";
import {
  acrossCompanies,
  currentCompanyId,
  runAsCompany,
} from "../platform/companyContext";
import { backgroundOrigin, sharedOrigin } from "../platform/companyIdentity";
import type { FeatureKey, FeatureStates } from "../platform/features";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { formatDay, isDocumentId } from "../platform/inputs";
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";
import { adminAddresses, mailFromOperator } from "./adminMails";
import {
  LEGAL_KIND_KEYS,
  LEGAL_KINDS,
  type LegalConsent,
  type LegalInput,
  type LegalKind,
  type LegalLink,
  type LegalText,
  legalNames,
  legalPath,
} from "./legal";

const asOperator = <T>(work: () => Promise<T>): Promise<T> =>
  runAsCompany(OPERATOR_ID, work);

const toText = (doc: LegalTextInterface): LegalText => ({
  id: String(doc._id),
  kind: doc.kind,
  label: doc.label,
  validFrom: doc.validFrom,
  changes: doc.changes,
  publishedAt: new Date(doc.publishedAt).toISOString(),
  text: doc.text,
  pdf: doc.pdf ? { name: doc.pdf.name, size: doc.pdf.size } : null,
  services: (doc.services ?? []).map(({ name, purpose, place }) => ({
    name,
    purpose,
    place,
  })),
});

/* Reading ---------------------------------------------------------- */

/** How long another server may still answer with the old version. */
const CACHE_TTL_MS = 30_000;
let known: { texts: LegalText[]; at: number } | null = null;
export const clearLegalCache = (): void => {
  known = null;
};

/** The latest version of each kind there is, also while switched off. */
async function latestTexts(): Promise<LegalText[]> {
  if (known && Date.now() - known.at < CACHE_TTL_MS) return known.texts;
  await dbConnect();
  const found = await asOperator(() =>
    Promise.all(
      LEGAL_KIND_KEYS.map((kind) =>
        LegalTextModel.findOne({ kind })
          .sort({ publishedAt: -1 })
          .lean<LegalTextInterface>()
      )
    )
  );
  const texts = found.flatMap((doc) => (doc ? [toText(doc)] : []));
  known = { texts, at: Date.now() };
  return texts;
}

/** What counts now; nothing while „Rechtliches für Firmen“ is off. */
export async function currentTexts(): Promise<LegalText[]> {
  return (await isFeatureOn("legalDocuments")) ? latestTexts() : [];
}

/** What a company has to say yes to. */
export const textsToAccept = async (): Promise<LegalText[]> =>
  (await currentTexts()).filter(({ kind }) => LEGAL_KINDS[kind].mustAccept);

/** One version for everybody who has its address; older ones as well. */
export async function findText(
  kind: LegalKind,
  version?: string
): Promise<LegalText | null> {
  const current = (await currentTexts()).find((text) => text.kind === kind);
  if (!version || version === current?.id) return current ?? null;
  if (!current || !isDocumentId(version)) return null;
  const doc = await asOperator(() =>
    LegalTextModel.findOne({ _id: version, kind }).lean<LegalTextInterface>()
  );
  return doc && toText(doc);
}

export async function readPdf(
  id: string
): Promise<{ name: string; bytes: Buffer } | null> {
  if (!isDocumentId(id) || !(await isFeatureOn("legalDocuments"))) return null;
  await dbConnect();
  const doc = await asOperator(() =>
    LegalTextModel.findById(id).select("+pdf.bytes").lean<LegalTextInterface>()
  );
  const bytes = doc?.pdf?.bytes as (Buffer & { buffer?: ArrayBuffer }) | null;
  return doc?.pdf && bytes
    ? { name: doc.pdf.name, bytes: Buffer.from(bytes.buffer ?? bytes) }
    : null;
}

/** For links in the dashboard: the website, also from the own address. */
export const toLinks = (
  texts: readonly LegalText[],
  requestOrigin: string
): LegalLink[] =>
  texts.map(({ id, kind, label }) => ({
    id,
    kind,
    label,
    name: LEGAL_KINDS[kind].name,
    url: `${sharedOrigin(requestOrigin)}/at-AT${legalPath(kind)}`,
  }));

/* The company of the frame ----------------------------------------- */

const ownConsents = () =>
  LegalConsentModel.find({}).lean<LegalConsentInterface[]>();

const toConsent = (doc: LegalConsentInterface): LegalConsent => ({
  textId: doc.textId,
  at: new Date(doc.acceptedAt!).toISOString(),
  by: doc.acceptedName,
});

/** What the company has not said yes to yet. Nothing for the operator. */
export async function openTexts(): Promise<LegalText[]> {
  if (isOperatorId(currentCompanyId())) return [];
  const texts = await textsToAccept();
  if (!texts.length) return [];
  const accepted = await LegalConsentModel.find(
    { textId: { $in: texts.map(({ id }) => id) }, acceptedAt: { $ne: null } },
    "textId"
  ).lean<{ textId: string }[]>();
  return texts.filter(
    ({ id }) => !accepted.some(({ textId }) => textId === id)
  );
}

export interface LegalPage {
  texts: (LegalText & { url: string; consent: LegalConsent | null })[];
  /** Older ones the company said yes to, the latest first. */
  before: (LegalConsent & { kind: LegalKind; label: string; url: string })[];
}

export async function legalPage(requestOrigin: string): Promise<LegalPage> {
  const texts = await currentTexts();
  const links = toLinks(texts, requestOrigin);
  const accepted = (await ownConsents()).filter((doc) => doc.acceptedAt);
  const of = (id: string) => accepted.find(({ textId }) => textId === id);
  return {
    texts: texts.map((text, index) => {
      const consent = of(text.id);
      return {
        ...text,
        url: links[index].url,
        consent: consent ? toConsent(consent) : null,
      };
    }),
    before: accepted
      .filter(({ textId }) => !texts.some(({ id }) => id === textId))
      .map((doc) => ({
        ...toConsent(doc),
        kind: doc.kind,
        label: doc.label,
        url: `${sharedOrigin(requestOrigin)}/at-AT${legalPath(doc.kind, doc.textId)}`,
      }))
      .sort((a, b) => b.at.localeCompare(a.at)),
  };
}

/**
 * Do these ids cover everything there is to accept today? If there is a
 * newer version meanwhile, the person has not read it.
 */
export async function coversAll(ids: unknown): Promise<boolean> {
  const given = Array.isArray(ids) ? ids : [];
  return (await textsToAccept()).every(({ id }) => given.includes(id));
}

/** Stays readable when the person is gone: „Anna Beispiel (anna@…)“. */
async function nameToKeep(dbUserId: string): Promise<string> {
  const user = await User.findById(
    dbUserId,
    "firstName lastName emailAddress"
  ).lean<{
    firstName?: string | null;
    lastName?: string | null;
    emailAddress?: string | null;
  }>();
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const address = user?.emailAddress ?? "";
  return name && address ? `${name} (${address})` : name || address;
}

/** Notes the yes of the company. Returns what is new. */
export async function acceptTexts(
  ids: readonly string[],
  /** Mongo `User._id` of the admin who says yes. */
  dbUserId: string,
  now = new Date()
): Promise<LegalText[]> {
  if (isOperatorId(currentCompanyId())) return [];
  const texts = (await openTexts()).filter(({ id }) => ids.includes(id));
  const acceptedName = texts.length ? await nameToKeep(dbUserId) : "";
  for (const { id, kind, label } of texts) {
    const save = () =>
      LegalConsentModel.updateOne(
        { textId: id },
        {
          $set: {
            kind,
            label,
            acceptedAt: now,
            acceptedBy: dbUserId,
            acceptedName,
          },
        },
        { upsert: true }
      );
    await save().catch((error: { code?: unknown } | null) => {
      // Two at the same moment: the entry is there now.
      if (error?.code !== 11000) throw error;
      return save();
    });
  }
  return texts;
}

/* The operator ----------------------------------------------------- */

export interface LegalOverview {
  /** Every version, the latest first. */
  versions: (LegalText & {
    /** Counts now. */
    isCurrent: boolean;
    accepted: { company: string; at: string; by: string }[];
    /** Names of the companies that did not say yes yet; only for the current. */
    missing: string[];
  })[];
}

export async function legalOverview(): Promise<LegalOverview> {
  await dbConnect();
  const [docs, consents, companies] = await Promise.all([
    asOperator(() =>
      LegalTextModel.find({})
        .sort({ publishedAt: -1 })
        .lean<LegalTextInterface[]>()
    ),
    acrossCompanies("legalConsents", () =>
      LegalConsentModel.find({ acceptedAt: { $ne: null } }).lean<
        LegalConsentInterface[]
      >()
    ),
    listCompanies(),
  ]);
  const customers = companies.filter(
    ({ id, state }) => !isOperatorId(id) && state !== "closed"
  );
  const names = new Map(companies.map(({ id, name }) => [id, name]));
  const latest = new Set<LegalKind>();
  return {
    versions: docs.map((doc) => {
      const text = toText(doc);
      const isCurrent = !latest.has(text.kind);
      latest.add(text.kind);
      const own = consents.filter(({ textId }) => textId === text.id);
      return {
        ...text,
        isCurrent,
        accepted: own.map((entry) => ({
          company: names.get(entry.tenantId) ?? "Gelöschte Firma",
          at: new Date(entry.acceptedAt!).toISOString(),
          by: entry.acceptedName,
        })),
        missing:
          isCurrent && LEGAL_KINDS[text.kind].mustAccept
            ? customers
                .filter(({ id }) => !own.some((entry) => entry.tenantId === id))
                .map(({ name }) => name)
            : [],
      };
    }),
  };
}

export async function publishText(
  { pdf, ...input }: LegalInput,
  publishedBy: string
): Promise<LegalText> {
  await dbConnect();
  const bytes = pdf && Buffer.from(pdf.base64, "base64");
  const doc = await asOperator(() =>
    LegalTextModel.create({
      ...input,
      pdf: bytes ? { name: pdf.name, size: bytes.length, bytes } : null,
      publishedAt: new Date(),
      publishedBy,
    })
  );
  clearLegalCache();
  return toText(doc.toObject() as LegalTextInterface);
}

/**
 * Takes a version back that nobody accepted: a typing error, the wrong
 * file. "USED": a company said yes, or subscriptions need it.
 */
export async function removeText(
  id: string
): Promise<LegalText | "USED" | null> {
  if (!isDocumentId(id)) return null;
  await dbConnect();
  const doc = await asOperator(() =>
    LegalTextModel.findById(id).lean<LegalTextInterface>()
  );
  if (!doc) return null;
  const accepted = await acrossCompanies("legalConsents", () =>
    LegalConsentModel.findOne(
      { textId: id, acceptedAt: { $ne: null } },
      "_id"
    ).lean()
  );
  if (accepted) return "USED";
  const isNeeded =
    LEGAL_KINDS[doc.kind].mustAccept &&
    (await asOperator(async () => {
      const others = await LegalTextModel.countDocuments({ kind: doc.kind });
      return others === 1 && (await isFeatureOn("subscriptions"));
    }));
  if (isNeeded) return "USED";
  await asOperator(() => LegalTextModel.deleteOne({ _id: id }));
  clearLegalCache();
  return toText(doc);
}

/** The name of a version in a sentence and in the change log. */
export const versionName = ({
  kind,
  label,
}: Pick<LegalText, "kind" | "label">): string =>
  `${LEGAL_KINDS[kind].name}, ${label}`;

/* Before subscriptions --------------------------------------------- */

/** Why „Abos“ cannot be switched on; null if everything is there. */
export async function missingForSubscriptions(): Promise<string | null> {
  const texts = await latestTexts();
  const missing = LEGAL_KIND_KEYS.filter(
    (kind) =>
      LEGAL_KINDS[kind].mustAccept && !texts.some((text) => text.kind === kind)
  );
  return missing.length
    ? `Zuerst bei „Betreiber“ → „Rechtliches“ hinterlegen: ${missing
        .map((kind) => LEGAL_KINDS[kind].title)
        .join(" und ")}.`
    : null;
}

type Switches = Partial<Record<FeatureKey, { on: boolean }>>;

/** Nobody pays without terms: what of a save has to stay as it is. */
export async function legalProblems(
  before: FeatureStates,
  values: Switches
): Promise<Partial<Record<FeatureKey, string>>> {
  if (!isOperatorId(currentCompanyId())) return {};
  const problems: Partial<Record<FeatureKey, string>> = {};
  const isOn = (key: FeatureKey) => values[key]?.on ?? before[key].on;
  if (values.subscriptions?.on && !before.subscriptions.on) {
    const missing = isOn("legalDocuments")
      ? await missingForSubscriptions()
      : "Zuerst bei „Firmen“ die Funktion „Rechtliches für Firmen“ einschalten.";
    if (missing) problems.subscriptions = missing;
  }
  if (
    values.legalDocuments?.on === false &&
    before.legalDocuments.on &&
    isOn("subscriptions")
  ) {
    problems.legalDocuments =
      "Solange „Abos und Abrechnung“ eingeschaltet ist, braucht es das.";
  }
  return problems;
}

/* Mails ------------------------------------------------------------ */

export const LEGAL_PATH = "/at-AT/dashboard/einstellungen/rechtliches";

/**
 * Tells every company about versions it has not accepted, once for each.
 * Called after publishing and by the daily run, which catches those that
 * were left over. Stops before the server does.
 */
export async function tellCompanies(budgetMs = 40_000): Promise<number> {
  const start = Date.now();
  if (!(await isFeatureOn("legalDocuments"))) return 0;
  const { tellByMail } = await asOperator(() =>
    featureConfig("legalDocuments")
  );
  if (!tellByMail || !(await textsToAccept()).length) return 0;
  let told = 0;
  for (const { id, state } of await listCompanies()) {
    if (isOperatorId(id) || state === "closed") continue;
    if (Date.now() - start > budgetMs) break;
    try {
      if (await runAsCompany(id, tellCompany)) told++;
    } catch (error) {
      console.error("LEGAL_MAIL_FAILED", id, error);
    }
  }
  return told;
}

async function tellCompany(): Promise<boolean> {
  const [open, consents] = await Promise.all([openTexts(), ownConsents()]);
  const news = open.filter(
    ({ id }) => !consents.some(({ textId, toldAt }) => textId === id && toldAt)
  );
  if (!news.length) return false;
  const [addresses, origin] = await Promise.all([
    adminAddresses(),
    backgroundOrigin(),
  ]);
  const names = news.map(({ kind, label }) => ({
    name: LEGAL_KINDS[kind].name,
    label,
  }));
  const sent = await mailFromOperator(
    addresses,
    buildDashboardMail({
      subject: `Bitte ansehen und zustimmen: ${legalNames(names)}`,
      paragraphs: [
        "Es gibt eine neue Fassung. Bitte lesen Sie sie im Dashboard und stimmen Sie dort zu.",
        ...news.flatMap(({ changes }) => (changes ? [changes] : [])),
      ],
      facts: news.map(({ kind, label, validFrom }) => [
        LEGAL_KINDS[kind].name,
        `${label}, gilt ab ${formatDay(validFrom)}`,
      ]),
      button: { label: "Ansehen", url: `${origin}${LEGAL_PATH}` },
    })
  );
  if (!sent) return false;
  for (const { id, kind, label } of news) {
    await LegalConsentModel.updateOne(
      { textId: id },
      { $set: { kind, label, toldAt: new Date() } },
      { upsert: true }
    );
  }
  return true;
}

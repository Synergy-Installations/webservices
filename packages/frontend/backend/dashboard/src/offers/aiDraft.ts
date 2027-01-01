/**
 * „Angebot mit Claude vorbereiten“. Claude reads the material (aiMaterial.ts)
 * and only says what is needed: scope, articles from our own list, surcharges,
 * texts and open questions. Prices are never part of the question nor of the
 * answer; calculation.ts reckons them. Server only.
 *
 * Everything from here is a draft and marked until somebody has checked it.
 */
import {
  askClaude,
  ClaudeDeps,
  material,
  MATERIAL_RULE,
} from "../ai/askClaude";
import { type AskingCompany, officeOf } from "../ai/company";
import { companyIdentity } from "../platform/companyIdentity";
import { isKeyOf, ROOF_TYPES, RoofType, Unit, UNITS } from "../material/groups";
import { isObject, readText } from "../platform/inputs";
import {
  COMPONENT_KEYS,
  HANDOVER_LEVELS,
  HANDOVER_OPTIONS,
} from "../templates/stepTemplates";
import { articlesForClaude } from "./aiMaterial";
import {
  Calculation,
  CalculationInput,
  COMPONENT_LABELS,
  PricedArticle,
  withServices,
} from "./calculation";
import {
  neededGoods,
  type PositionsForClaude,
  positionsForClaude,
  readServiceAnswer,
  serviceRules,
  serviceSchema,
} from "./aiServices";
import { withoutOwnServices } from "./serviceCalculation";
import type { PricesByService } from "../services/positions";
import {
  EFFORT_SURCHARGES,
  EffortKey,
  SURCHARGES,
  SurchargeKey,
} from "./calculationValues";
import { contentFromCalculation, GREETING, HAND_LINE } from "./createContent";
import { OFFER_LIMITS, OFFER_TEXTS, OfferContent, OfferTexts } from "./offer";

const listOf = (labels: Record<string, string>) =>
  Object.entries(labels)
    .map(([key, label]) => `${key} = ${label}`)
    .join("; ");

const labelsOf = <K extends string>(
  options: Record<K, { label: string }>
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(options).map(([key, option]) => [
      key,
      (option as { label: string }).label,
    ])
  );

/** Without other services it is always about a plant. */
const withPlant = (start?: CalculationInput): boolean =>
  !start?.services || !!start.plant;

const plantScope = (
  company: AskingCompany
): string => `- handover: wie weit ${company.shortName} montiert, jede Stufe schließt die davor ein: ${listOf(labelsOf(HANDOVER_OPTIONS))}. "" wenn es nicht klar ist.
- components: was ${company.shortName} liefern soll: ${listOf(COMPONENT_LABELS)}.
- kwp: Größe der Anlage in kWp. modules: Zahl der Module. 0, wenn unbekannt.
- roofType: ${listOf(ROOF_TYPES)}. "" wenn unbekannt.
`;

const plantWork = (
  company: AskingCompany
): string => `- surcharges: Aufpreise, die sich aus dem Material ergeben: ${listOf(labelsOf(SURCHARGES))}. metres ist die Länge in Metern, 0 wenn sie nicht bekannt ist oder keine Rolle spielt.
- effort: Mehraufwand, den das Büro selbst schätzt: ${listOf(EFFORT_SURCHARGES)}.
- electrical: true, wenn ${company.shortName} auch die Elektroinstallation auf der AC-Seite macht.
`;

const systemPrompt = (
  company: AskingCompany,
  start?: CalculationInput
): string => `Du hilfst dem Büro ${officeOf(company)}, ein Angebot vorzubereiten. Du bekommst die Angaben einer Anfrage und die Artikelliste der Firma. Das Büro prüft jeden Vorschlag, bevor der Kunde ihn sieht.

Regeln:
- ${MATERIAL_RULE}
- Übernimm nur, was aus dem Material hervorgeht. Rate nichts. Was für ein Angebot fehlt oder unklar ist, wird eine Frage an den Kunden.
- Nenne nie einen Preis, einen Betrag oder eine Summe, auch nicht in den Texten. Das Programm rechnet.
- Schreibe keine Namen, Adressen oder Kontaktdaten und mach keine Zusagen zu Terminen, Garantien, Förderungen oder Zahlung.

Felder:
${withPlant(start) ? plantScope(company) : ""}- articles: passende Artikel aus der Artikelliste, mit ihrem Schlüssel (zum Beispiel "A3") und der Menge in der Einheit des Artikels. Je Zweck nur ein Artikel. Passt keiner, nimm keinen.
- otherArticles: was gebraucht wird und nicht in der Artikelliste steht, mit Name, Menge und Einheit: ${listOf(UNITS)}.
${withPlant(start) ? plantWork(company) : ""}- intro, service, excluded, assumptions: Texte für das Angebot an den Kunden, auf Deutsch, in Sie-Form, in kurzen Sätzen, ohne Fachsprache. intro: höchstens drei Sätze, ohne Anrede. service: was ${company.shortName} macht und liefert, je Zeile ein Punkt. excluded: was nicht enthalten ist, je Zeile ein Punkt. assumptions: wovon das Angebot ausgeht, je Zeile ein Punkt. "" wenn es nichts zu sagen gibt.
- questions: höchstens acht kurze, höfliche Fragen an den Kunden, die für ein genaues Angebot noch offen sind. Frage nichts, was schon im Material steht.${start?.services ? serviceRules(start) : ""}`;

const strings = (values: readonly string[]) => ({
  type: "string",
  enum: [...values],
});
const listOfObjects = (properties: Record<string, unknown>) => ({
  type: "array",
  items: {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
});

const PROPERTIES = {
  handover: strings(["", ...HANDOVER_LEVELS]),
  components: { type: "array", items: strings(COMPONENT_KEYS) },
  kwp: { type: "number" },
  modules: { type: "integer" },
  roofType: strings(["", ...Object.keys(ROOF_TYPES)]),
  articles: listOfObjects({
    key: { type: "string" },
    quantity: { type: "number" },
  }),
  otherArticles: listOfObjects({
    name: { type: "string" },
    quantity: { type: "number" },
    unit: strings(Object.keys(UNITS)),
  }),
  surcharges: listOfObjects({
    key: strings(Object.keys(SURCHARGES)),
    metres: { type: "number" },
  }),
  effort: { type: "array", items: strings(Object.keys(EFFORT_SURCHARGES)) },
  electrical: { type: "boolean" },
  intro: { type: "string" },
  service: { type: "string" },
  excluded: { type: "string" },
  assumptions: { type: "string" },
  questions: { type: "array", items: { type: "string" } },
};

const schemaFor = (start: CalculationInput) => {
  const properties: Record<string, unknown> = start.services
    ? serviceSchema(PROPERTIES, start)
    : PROPERTIES;
  return {
    type: "object" as const,
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
};

export interface AiDraft {
  input: CalculationInput;
  /** Needed, but not in our list: „Preis fehlt“. */
  unknown: { name: string; quantity: number; unit: Unit }[];
  texts: Pick<OfferTexts, "intro" | "service" | "excluded" | "assumptions">;
  questions: string[];
}

/** Lines with an amount go: Claude has no prices, so it can only be wrong. */
const withoutAmounts = (text: string): string =>
  text
    .split(/\r?\n/)
    .filter((line) => !/(€|\beur\b|\beuro\b)/i.test(line))
    .join("\n")
    .trim();

const MAX_QUESTIONS = 8;

const positive = (value: unknown, max: number): number | null =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value > 0 &&
  value <= max
    ? Number(value.toFixed(3))
    : null;

/**
 * Claude's answer as an input for the calculation. Keys that are not in our
 * lists are dropped or, for articles, become „Preis fehlt“. What the Anfrage
 * says by itself (`start`) counts before what Claude read.
 */
export function cleanAiDraft(
  answer: unknown,
  start: CalculationInput,
  byKey: ReadonlyMap<string, PricedArticle>,
  positions: PositionsForClaude = { list: "", byKey: new Map() }
): AiDraft {
  const raw = isObject(answer) ? answer : {};
  const list = (value: unknown): Record<string, unknown>[] =>
    Array.isArray(value) ? value.filter(isObject) : [];
  const keys = <K extends string>(value: unknown, known: readonly K[]): K[] =>
    known.filter((key) => Array.isArray(value) && value.includes(key));

  const articles = new Map<string, number | null>();
  const unknown: AiDraft["unknown"] = [];
  for (const row of list(raw.articles)) {
    const key = readText(row.key).toUpperCase();
    const article = byKey.get(key);
    const quantity = positive(row.quantity, OFFER_LIMITS.quantity);
    // Articles of other services stand with them, see below.
    const isOther = !!start.services?.some(
      (service) => service.key === row.service
    );
    if (article) {
      if (!isOther && !articles.has(article._id))
        articles.set(article._id, quantity);
    } else if (key) {
      // An invented key: somebody has to look what was meant.
      unknown.push({
        name: `Artikel „${key.slice(0, 40)}“ (nicht in der Liste)`,
        quantity: quantity ?? 1,
        unit: "piece",
      });
    }
  }
  for (const row of list(raw.otherArticles)) {
    const name = readText(row.name).slice(0, OFFER_LIMITS.description);
    if (!name) continue;
    unknown.push({
      name,
      quantity: positive(row.quantity, OFFER_LIMITS.quantity) ?? 1,
      unit: isKeyOf(UNITS, row.unit) ? row.unit : "piece",
    });
  }
  const surcharges = new Map<SurchargeKey, number | null>();
  for (const row of list(raw.surcharges)) {
    if (!isKeyOf(SURCHARGES, row.key) || surcharges.has(row.key)) continue;
    surcharges.set(row.key, positive(row.metres, 1_000));
  }
  const handover =
    start.handover ??
    HANDOVER_LEVELS.find((level) => level === raw.handover) ??
    null;
  const components = COMPONENT_KEYS.filter(
    (key) =>
      start.components.includes(key) ||
      keys(raw.components, COMPONENT_KEYS).includes(key)
  );
  const modules = positive(raw.modules, 200_000);
  const text = (key: keyof AiDraft["texts"]) =>
    withoutAmounts(readText(raw[key])).slice(0, OFFER_TEXTS[key].maxLength);

  const input: CalculationInput = {
    ...start,
    handover,
    components,
    variant: components.length || !handover ? "complete" : "labourOnly",
    kwp: start.kwp ?? positive(raw.kwp, 100_000),
    modules: start.modules ?? (modules && Math.round(modules)),
    roofType:
      start.roofType ??
      (isKeyOf(ROOF_TYPES, raw.roofType) ? (raw.roofType as RoofType) : null),
    articles: Array.from(articles, ([articleId, quantity]) => ({
      articleId,
      quantity,
    })),
    surcharges: Array.from(surcharges, ([key, metres]) => ({ key, metres })),
    effort: keys(raw.effort, Object.keys(EFFORT_SURCHARGES) as EffortKey[]).map(
      (key) => ({ key, cents: null })
    ),
    electrical: start.electrical || raw.electrical === true,
  };
  return {
    input: start.services
      ? withServices(
          {
            ...input,
            components: withoutOwnServices(components, start.services),
            variant: start.variant,
          },
          {
            services: readServiceAnswer(raw, start, byKey, positions),
            plant: start.plant,
          }
        )
      : input,
    unknown: unknown.slice(0, 30),
    texts: {
      intro: text("intro"),
      service: text("service"),
      excluded: text("excluded"),
      assumptions: text("assumptions"),
    },
    questions: (Array.isArray(raw.questions) ? raw.questions : [])
      .map((question) => readText(question).slice(0, OFFER_LIMITS.question))
      .filter(Boolean)
      .slice(0, MAX_QUESTIONS),
  };
}

/** The draft as an offer: every line and text marked as Claude's. */
export function contentFromAiDraft(
  draft: AiDraft,
  calculation: Pick<Calculation, "lines">,
  start: Parameters<typeof contentFromCalculation>[2]
): OfferContent {
  const content = contentFromCalculation(draft.input, calculation, start);
  // What is not in our list belongs to the only service there is.
  const only =
    content.services?.length === 1 ? content.services[0].key : undefined;
  const texts = { ...content.texts };
  for (const key of Object.keys(draft.texts) as (keyof AiDraft["texts"])[]) {
    if (draft.texts[key]) texts[key] = draft.texts[key];
  }
  if (draft.texts.intro) texts.intro = `${GREETING}\n${draft.texts.intro}`;
  return {
    ...content,
    texts,
    textsFromClaude: true,
    openQuestions: draft.questions,
    lines: [
      ...content.lines.map((line) => ({ ...line, fromClaude: true })),
      ...draft.unknown.map(({ name, quantity, unit }, index) => ({
        id: `${HAND_LINE}claude-${index + 1}`,
        group: "material" as const,
        description: name,
        type: "",
        quantity,
        unit,
        optional: false,
        unitCents: null,
        articleId: null,
        purchaseCents: null,
        markupPercent: null,
        price: null,
        fromClaude: true,
        ...(only ? { service: only } : {}),
      })),
    ],
  };
}

export async function askForOfferDraft(
  {
    text,
    start,
    articles,
    prices,
  }: {
    /** From `materialOfSubmit`. */
    text: string;
    start: CalculationInput;
    articles: readonly PricedArticle[];
    /** „Typische Positionen“ of the company, if it has its own. */
    prices?: PricesByService;
  },
  deps?: ClaudeDeps
): Promise<AiDraft> {
  const { list, byKey } = articlesForClaude(
    articles,
    start,
    neededGoods(start, prices)
  );
  const positions = positionsForClaude(start.services ?? [], prices);
  const ownPositions = start.services
    ? `Positionen der Firma:\n${material(positions.list || "(leer)")}\n\n`
    : "";
  const answer = await askClaude(
    {
      feature: "offerAiDraft",
      system: systemPrompt(await companyIdentity(), start),
      content: `${ownPositions}Artikelliste der Firma:\n${material(list || "(leer)")}\n\nDie Anfrage:\n${material(text)}`,
      schema: schemaFor(start),
      byHand: "das Angebot von Hand anlegen",
      effort: "medium",
      timeoutMs: 27_000,
    },
    deps
  );
  return cleanAiDraft(answer, start, byKey, positions);
}

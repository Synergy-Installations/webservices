/**
 * What Claude gets to read about an Anfrage: answers, plan, note and chosen
 * messages, without names, addresses, phone numbers and e-mail addresses.
 * Pure.
 */
import { GOODS_GROUPS, ROOF_TYPES, UNITS } from "../material/groups";
import { activeAreas, areaKwp, sizeOf } from "../pvConfigurator/energy";
import type { PvPlan } from "../pvConfigurator/plan";
import { extractSubmitFields } from "../scheduling/submitFields";
import { configuratorFormUids } from "../submits/submitSources";
import {
  CalculationInput,
  COMPONENT_GOODS,
  fitsRoof,
  PricedArticle,
} from "./calculation";
import { formsOf, noteOf, planOf } from "./prefill";

/** Contact data are asked in forms that start with this. */
const CONTACT_FORMS = "submit-form-";
const CONTACT_WORDS =
  /name|adresse|straße|plz|postleitzahl|\bort\b|telefon|handy|e-?mail/i;

const EMAIL = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}/gi;
const PHONE = /(?:\+|\b0)\d[\d\s/().-]{5,}\d/g;
const DATE_FIRST = /^\d{1,2}\.\s?\d{1,2}\.(\s?\d{2,4})?/;
const STREET =
  /[A-ZÄÖÜ][\wäöüß-]*(?:\s[A-ZÄÖÜ][\wäöüß-]*)?\s?(?:straße|strasse|str\.|gasse|allee)\s*\d+[a-z]?(?:\/\d+)*/gi;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A word for itself, also next to an umlaut (`\b` does not know those). */
const wordPattern = (word: string) =>
  new RegExp(`(?<![\\p{L}\\d])${escaped(word)}(?![\\p{L}\\d])`, "giu");

/** Words of a name that are no name: „Familie Muster“, „Muster GmbH“. */
const NO_NAMES = new Set(["herr", "frau", "familie", "firma", "gmbh", "und"]);

/**
 * Text without what shows who it is about. `known` are name and address of
 * the customer. Names nobody told us about cannot be found; that is why the
 * office chooses the messages itself.
 */
export function withoutContactData(
  text: string,
  known: { name: string; address: string }
): string {
  let result = text
    .replace(EMAIL, "[E-Mail]")
    .replace(PHONE, (found) =>
      DATE_FIRST.test(found) || found.replace(/\D/g, "").length < 7
        ? found
        : "[Telefon]"
    )
    .replace(STREET, "[Adresse]");
  for (const part of known.address.split(/\r?\n|,/)) {
    const place = part.trim();
    if (place.length > 3) result = result.replace(wordPattern(place), "[Ort]");
    // „1000 Musterstadt“: also the name of the town alone.
    const town = /^\d{4,5}\s+(.{3,})$/.exec(place)?.[1];
    if (town) result = result.replace(wordPattern(town), "[Ort]");
  }
  for (const word of known.name.split(/[\s,.]+/)) {
    if (word.length < 3 || NO_NAMES.has(word.toLowerCase())) continue;
    result = result.replace(wordPattern(word), "[Name]");
  }
  return result;
}

const decimal = (value: number, digits = 1) =>
  String(Number(value.toFixed(digits))).replace(".", ",");

/** Answers of the Fragebogen, one per line, without the contact page. */
function answerLines(data: unknown): string[] {
  const skipped = configuratorFormUids();
  return formsOf(data).flatMap((form) => {
    const { uid = "", title = "", selected } = form ?? {};
    if (
      !selected ||
      uid.startsWith(CONTACT_FORMS) ||
      skipped.includes(uid) ||
      CONTACT_WORDS.test(title)
    ) {
      return [];
    }
    const options = Array.isArray(selected.selectedOptions)
      ? selected.selectedOptions.filter(
          (option): option is string =>
            typeof option === "string" && !/^bitte auswählen$/i.test(option)
        )
      : [];
    const value =
      options.join(", ") ||
      [selected.selectedValue, selected.inputValue]
        .map((entry) =>
          typeof entry === "string" || typeof entry === "number"
            ? String(entry).trim()
            : ""
        )
        .find(Boolean) ||
      "";
    return value ? [`${title || uid}: ${value}`] : [];
  });
}

const MOUNT_WORDS: Record<string, string> = {
  pitched: "Schrägdach",
  flat: "Flachdach",
  facade: "Fassade",
  ground: "Freifläche",
  balcony: "Balkon",
};
const COVERING_WORDS: Record<string, string> = {
  tiles: "Ziegel",
  trapezoid: "Trapezblech",
  seam: "Stehfalz",
  corrugated: "Welldach",
  slate: "Schiefer",
  bitumen: "Bitumen",
};

/** The PV-Plan without the postal code. */
function planLines(plan: PvPlan): string[] {
  const size = sizeOf(plan);
  return [
    `Geplante Größe: ${decimal(size.kwp)} kWp${size.storageKwh ? `, Speicher ${decimal(size.storageKwh)} kWh` : ""}`,
    ...activeAreas(plan).map((area, index) => {
      const covering = area.covering && COVERING_WORDS[area.covering];
      const modules =
        area.mode === "modules"
          ? `${area.moduleCount} Module mit ${area.moduleWp} Wp`
          : `${decimal(area.areaM2)} m²`;
      return `Fläche ${index + 1}: ${MOUNT_WORDS[area.mount]}${covering ? ` (${covering})` : ""}, ${modules}, ${decimal(areaKwp(area))} kWp, Neigung ${decimal(area.tilt)}°`;
    }),
    ...(plan.heating !== "none"
      ? ["Heizung mit Strom oder Wärmepumpe (vorhanden oder geplant)"]
      : []),
    ...(plan.eCar !== "no" ? ["E-Auto (vorhanden oder geplant)"] : []),
  ];
}

const LONGEST = { answers: 12_000, note: 3_000, messages: 12_000 };

export function materialOfSubmit(
  submit: { data?: unknown; manual?: unknown; title?: string | null },
  messages: readonly { fromOffice: boolean; text: string }[] = []
): string {
  const { customerName, address } = extractSubmitFields(submit);
  const clean = (text: string) =>
    withoutContactData(text, { name: customerName, address });
  const plan = planOf(submit);
  const answers = answerLines(submit.data).join("\n");
  const note = noteOf(submit);
  const chat = messages
    .map(({ fromOffice, text }) => `${fromOffice ? "Büro" : "Kunde"}: ${text}`)
    .join("\n\n");
  return [
    ["Angaben des Kunden", clean(answers).slice(0, LONGEST.answers)],
    ["Plan aus dem PV-Konfigurator", plan ? planLines(plan).join("\n") : ""],
    ["Notiz", clean(note).slice(0, LONGEST.note)],
    ["Nachrichten", clean(chat).slice(0, LONGEST.messages)],
  ]
    .filter(([, text]) => text.trim())
    .map(([heading, text]) => `${heading}:\n${text}`)
    .join("\n\n");
}

/** More would cost a lot and make the choice worse. */
export const MAX_ARTICLES = 300;

/**
 * The articles Claude may choose from, with short keys („A12“) instead of
 * our ids and without any price. Goods the job needs come first.
 */
export function articlesForClaude(
  articles: readonly PricedArticle[],
  { components, roofType }: Pick<CalculationInput, "components" | "roofType">,
  needed: ReadonlySet<string> = new Set<string>(
    components.map((component) => COMPONENT_GOODS[component])
  )
): { list: string; byKey: Map<string, PricedArticle> } {
  const rank = (article: PricedArticle) =>
    needed.has(article.goodsGroup) ? 0 : 1;
  const chosen = articles
    .filter((article) => article.active && fitsRoof(article, roofType))
    .map((article, index) => ({ article, index }))
    .sort((a, b) => rank(a.article) - rank(b.article) || a.index - b.index)
    .slice(0, MAX_ARTICLES)
    .map(({ article }) => article);
  const byKey = new Map(
    chosen.map((article, index) => [`A${index + 1}`, article])
  );
  const list = Array.from(byKey)
    .map(([key, article]) => {
      const roofs = article.roofTypes.map((roof) => ROOF_TYPES[roof]);
      return `${key}: ${article.name} (${GOODS_GROUPS[article.goodsGroup]}, ${UNITS[article.unit]}${roofs.length ? `, nur für ${roofs.join("/")}` : ""})`;
    })
    .join("\n");
  return { list, byKey };
}

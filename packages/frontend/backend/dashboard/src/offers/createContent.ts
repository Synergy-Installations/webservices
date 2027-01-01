/**
 * The content of a new offer: lines from the calculation and texts that only
 * say what the calculation already knows. Conditions of SYNERGIE (payment,
 * guarantee) are not invented here; the office writes them. Pure.
 */
import { OFFER_GROUPS, OfferGroup, ROOF_TYPES } from "../material/groups";
import { HANDOVER_OPTIONS } from "../templates/stepTemplates";
import {
  Calculation,
  CalculationInput,
  COMPONENT_LABELS,
  OfferVariant,
} from "./calculation";
import type { OfferLine } from "./lines";
import { emptyContent, OFFER_LIMITS, OfferContent, OfferTexts } from "./offer";
import { type ServiceInput, servicesOfInput } from "./serviceCalculation";

const decimal = (value: number) => String(value).replace(".", ",");

export const GREETING = "Guten Tag,";

const INTRO = `${GREETING}
vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen die folgenden Leistungen an:`;

const VARIANT_TITLES: Record<OfferVariant, string> = {
  complete: "Photovoltaik-Anlage",
  materialOnly: "Material für Ihre Photovoltaik-Anlage",
  labourOnly: "Montage Ihrer Photovoltaik-Anlage",
};

const VARIANT_WORDS: Record<OfferVariant, string> = {
  complete: "",
  materialOnly: "Material: ",
  labourOnly: "Montage: ",
};

/** „Wärmepumpe (10 kW)“ */
const sizedName = ({ name, units, unit }: ServiceInput): string =>
  units ? `${name} (${`${decimal(units)} ${unit}`.trim()})` : name;

export const offerTitle = ({
  kwp,
  variant,
  services = [],
  plant,
}: Pick<CalculationInput, "kwp" | "variant" | "services" | "plant">): string =>
  services.length
    ? (
        VARIANT_WORDS[variant] +
        [
          ...(plant
            ? [plant.name + (kwp ? ` (${decimal(kwp)} kWp)` : "")]
            : []),
          ...services.map(sizedName),
        ].join(", ")
      ).slice(0, OFFER_LIMITS.title)
    : VARIANT_TITLES[variant] + (kwp ? ` mit ${decimal(kwp)} kWp` : "");

/** What is offered, what is not, and what the price is based on. */
export function textsFor(
  input: CalculationInput
): Pick<OfferTexts, "intro" | "service" | "excluded" | "assumptions"> {
  const service: string[] = [];
  const excluded: string[] = [];
  const assumptions: string[] = [];
  const withWork = input.variant !== "materialOnly";
  const withMaterial = input.variant !== "labourOnly";
  const services = input.services ?? [];
  const hasPlant = !services.length || !!input.plant;

  if (withWork && input.handover) {
    service.push(
      `Montage der Anlage bis einschließlich ${HANDOVER_OPTIONS[input.handover].label}`
    );
  }
  if (withMaterial && input.components.length) {
    service.push(
      `Lieferung: ${input.components.map((key) => COMPONENT_LABELS[key]).join(", ")}`
    );
  }
  if (withWork && input.electrical) {
    service.push(
      "Elektroinstallation (AC) mit Einreichung beim Netzbetreiber, Prüfbefund und Inbetriebnahme"
    );
  }

  // What the work of each service is, its lines say.
  service.push(...services.map(sizedName));

  if (!withWork) excluded.push("Montage und Elektroinstallation");
  else if (hasPlant && !input.electrical) {
    excluded.push("Elektroinstallation (AC)");
  }
  if (!withMaterial) excluded.push("Material");

  if (input.kwp) {
    assumptions.push(
      `Größe der Anlage: ${decimal(input.kwp)} kWp${input.modules ? ` mit ${input.modules} Modulen` : ""}`
    );
  }
  if (input.roofType) {
    assumptions.push(`Dachart: ${ROOF_TYPES[input.roofType]}`);
  }
  for (const { name, label, unit, units } of services) {
    if (!units) continue;
    assumptions.push(
      `${name}: ${label ? `${label} ` : ""}${decimal(units)} ${unit}`.trim()
    );
  }
  const cables = input.surcharges
    .map(({ metres }) => metres)
    .filter((metres): metres is number => metres !== null);
  if (withWork && cables.length) {
    assumptions.push(`Kabelweg: bis ${decimal(Math.max(...cables))} m`);
  }

  return {
    intro: INTRO,
    service: service.join("\n"),
    excluded: excluded.join("\n"),
    assumptions: assumptions.join("\n"),
  };
}

export const contentFromCalculation = (
  input: CalculationInput,
  { lines }: Pick<Calculation, "lines">,
  start: Pick<OfferContent, "validUntil" | "recipient"> & {
    payment: string;
    /** Written by the company; without: that of the program. */
    intro?: string;
  }
): OfferContent => {
  const services = servicesOfInput(input);
  return emptyContent({
    title: offerTitle(input),
    variant: input.variant,
    customerType: input.customerType,
    tax: input.tax,
    lines,
    calculation: input,
    recipient: start.recipient,
    validUntil: start.validUntil,
    texts: {
      ...textsFor(input),
      ...(start.intro === undefined ? {} : { intro: start.intro }),
      payment: start.payment,
    },
    ...(services.length ? { services } : {}),
  });
};

/** Lines of the office start with this; the calculation never makes such. */
export const HAND_LINE = "hand:";

/**
 * The lines after calculating again: what the calculation made is replaced,
 * what the office wrote stays, in its group. „Auf Wunsch“ is kept, and so is
 * „von Claude vorgeschlagen“: calculating is not checking.
 */
export function mergeCalculated(
  before: readonly OfferLine[],
  calculated: readonly OfferLine[]
): OfferLine[] {
  const own = before.filter((line) => line.id.startsWith(HAND_LINE));
  const wasOptional = new Set(
    before.filter((line) => line.optional).map((line) => line.id)
  );
  const wasFromClaude = new Set(
    before.filter((line) => line.fromClaude).map((line) => line.id)
  );
  return (Object.keys(OFFER_GROUPS) as OfferGroup[]).flatMap((group) => [
    ...calculated
      .filter((line) => line.group === group)
      .map((line) => ({
        ...line,
        optional: wasOptional.has(line.id),
        fromClaude: wasFromClaude.has(line.id),
      })),
    ...own.filter((line) => line.group === group),
  ]);
}

/** Lines the office has changed since the calculation made them. */
export function changedByHand(
  lines: readonly OfferLine[],
  calculated: readonly OfferLine[]
): OfferLine[] {
  return lines.filter((line) => {
    const made = calculated.find(({ id }) => id === line.id);
    return (
      !!made &&
      (made.description !== line.description ||
        made.type !== line.type ||
        made.quantity !== line.quantity ||
        made.unitCents !== line.unitCents)
    );
  });
}

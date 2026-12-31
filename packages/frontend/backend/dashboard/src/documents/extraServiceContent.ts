/** A Zusatzleistung as the customer signs it; no price, as on the page. Pure. */
import { type ExtraService, extraHours } from "../orders/extraServices";
import { hoursLabel } from "../orders/workTime";
import { formatDay } from "../platform/inputs";
import type { SignedContent } from "./signatures";

export function extraServiceContent(
  service: Omit<ExtraService, "price">,
  about: { project: string; customer: string },
  statement: string
): SignedContent {
  const facts = [
    ["Projekt", about.project],
    ["Kunde", about.customer],
    ["Tag", formatDay(service.day)],
    ["Personen", service.hours > 0 ? String(service.persons) : ""],
    [
      "Stunden zusammen",
      service.hours > 0 ? hoursLabel(extraHours(service)) : "",
    ],
    ["Kilometer", service.km > 0 ? String(service.km).replace(".", ",") : ""],
    ["Gemacht von", service.performedBy],
  ] as const;
  return {
    title: `Zusatzleistung vom ${formatDay(service.day)}`,
    facts: facts.filter(([, value]) => value),
    parts: [
      {
        title: "Was gemacht wurde",
        text: service.what,
        photos: service.photos.map(({ name, filePath }) => ({
          name,
          filePath,
        })),
      },
      { title: "Material", text: service.material, photos: [] },
    ].filter(({ text }) => text),
    statement,
  };
}

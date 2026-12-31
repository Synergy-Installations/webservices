import { useEffect, useId, useState } from "react";
import {
  darkEnough,
  readColor,
} from "@com.synergy/frontend-backend-dashboard/companies/look";
import {
  FORM_BACKGROUNDS,
  FORM_CORNERS,
  FORM_FONTS,
  formColor,
  type FormLook,
} from "@com.synergy/frontend-backend-dashboard/forms/look";
import { ActionButton, CheckField, SelectField } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const labels = <K extends string>(
  list: Record<K, { label: string }>
): Record<K, string> =>
  Object.fromEntries(
    (Object.keys(list) as K[]).map((key) => [key, list[key].label])
  ) as Record<K, string>;

/** One colour for buttons and lines. White words stand on it. */
const ColorField = ({
  value,
  companyColor,
  onChange,
}: {
  value: string;
  companyColor: string;
  onChange: (value: string) => void;
}) => {
  const t = useT();
  const id = useId();
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  const color = readColor(typed);
  const take = (text: string) => {
    const next = readColor(text);
    if (next) onChange(darkEnough("color", next));
    else setTyped(text);
  };
  const isWrong = typed.trim() !== "" && !color;
  return (
    <div className="text-sm text-gray-900">
      <label htmlFor={id} className="mb-1 block">
        {t("Farbe für Knöpfe und Linien")}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          aria-label={t("Farbe auswählen")}
          value={formColor({ color: value }, { color: companyColor })}
          onChange={(event) => take(event.target.value)}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-gray-400 bg-white p-1"
        />
        <input
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={7}
          placeholder={t("wie Firma")}
          value={typed}
          aria-invalid={isWrong}
          aria-describedby={`${id}-text`}
          onChange={(event) => take(event.target.value)}
          className={`${inputClasses} !w-32 ${isWrong ? "!border-red-600" : ""}`}
        />
        {value && (
          <ActionButton variant="quiet" onClick={() => onChange("")}>
            {t("Farbe der Firma nehmen")}
          </ActionButton>
        )}
      </div>
      <p
        id={`${id}-text`}
        className={`mt-1 ${isWrong ? "text-red-700" : "text-gray-600"}`}
      >
        {t(
          isWrong
            ? "Bitte eine Farbe wie #0e7490."
            : "Sehr helle Farben werden etwas dunkler, damit man die weiße Schrift auf den Knöpfen lesen kann."
        )}
      </p>
    </div>
  );
};

/** Colour, logo, font, corners, background. */
export const LookPart = ({
  look,
  company,
  onChange,
}: {
  look: FormLook;
  company: { color: string; logo: string };
  onChange: (look: FormLook) => void;
}) => {
  const t = useT();
  const change = (patch: Partial<FormLook>) => onChange({ ...look, ...patch });
  return (
    <Card title={t("Aussehen")}>
      <div className="flex flex-col gap-5">
        <ColorField
          value={look.color}
          companyColor={company.color}
          onChange={(color) => change({ color })}
        />
        <CheckField
          label={t("Logo oben zeigen")}
          help={t(
            company.logo
              ? undefined
              : "Sie haben noch kein Logo. Sie laden es bei den Einstellungen unter „Firma“ hoch."
          )}
          checked={look.showLogo}
          onChange={(showLogo) => change({ showLogo })}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={t("Schrift")}
            value={look.font}
            options={t.all(labels(FORM_FONTS))}
            onChange={(font) => change({ font: font as FormLook["font"] })}
          />
          <SelectField
            label={t("Ecken")}
            value={look.corners}
            options={t.all(labels(FORM_CORNERS))}
            onChange={(corners) =>
              change({ corners: corners as FormLook["corners"] })
            }
          />
          <SelectField
            label={t("Hintergrund")}
            value={look.background}
            options={t.all(labels(FORM_BACKGROUNDS))}
            onChange={(background) =>
              change({ background: background as FormLook["background"] })
            }
          />
        </div>
      </div>
    </Card>
  );
};

export default LookPart;

import { useTranslations } from "next-intl";
import {
  PV_OPTION_LIMITS,
  PV_OWN_TEXT_KEYS,
  PV_OWN_TEXTS,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { TextField } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import type { PartProps } from "./parts";
import { useT } from "../../shared/language/useT";

/** Sentences of the company in place of ours. */
export const TextsPart = ({ draft: { texts }, onChange }: PartProps) => {
  const t = useT();
  const ours = useTranslations("LandingPage.PvConfigurator");
  return (
    <Card title={t("Texte")}>
      <p className="mb-4 text-sm text-gray-600">
        {t(
          "Leere Felder zeigen unseren Satz, passend zur Sprache des Fragebogens. Ihr eigener Satz steht in beiden Sprachen so da."
        )}
      </p>
      <div className="flex flex-col gap-4">
        {PV_OWN_TEXT_KEYS.map((key) => {
          const { label, replaces } = PV_OWN_TEXTS[key];
          return (
            <TextField
              key={key}
              label={t(label)}
              help={t(`Unser Satz: „${ours.raw(replaces)}“`)}
              rows={2}
              maxLength={PV_OPTION_LIMITS.text}
              value={texts[key]}
              onChange={(text) =>
                onChange({ texts: { ...texts, [key]: text } })
              }
            />
          );
        })}
      </div>
    </Card>
  );
};

export default TextsPart;

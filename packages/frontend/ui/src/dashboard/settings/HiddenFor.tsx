"use client";

import {
  type AudienceKey,
  audienceChoices,
} from "@com.synergy/frontend-backend-dashboard/builder/audiences";
import {
  featureDefinition,
  FeatureKey,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { ChevronDown } from "lucide-react";
import { AudienceChecks } from "../builder/AudienceChecks";
import { useOwnRoles } from "../builder/useOwnRoles";
import { focusRing } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/**
 * „Wer sieht das?“ of a function. Only roles that may know about it at all;
 * administrators always see everything.
 */
export const HiddenFor = ({
  feature,
  value,
  onChange,
}: {
  feature: FeatureKey;
  value: string[];
  onChange: (hiddenFor: string[]) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const roles = useOwnRoles();
  if (!isOn("menuEditor")) return null;
  const { knownTo } = featureDefinition(feature);
  const choices = audienceChoices(roles, t).filter(
    ({ key }) =>
      key !== "admin" &&
      (knownTo === "everyone" || key !== "customer") &&
      (knownTo !== "office" || key !== "crew")
  );
  const seenBy = choices.filter(({ key }) => !value.includes(key));
  return (
    <details className="group mt-2">
      <summary
        className={`inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 rounded text-sm text-gray-700 ${focusRing}`}
      >
        <ChevronDown
          className="h-4 w-4 text-gray-500 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
        {t(
          `Wer sieht das? ${value.length ? [t("Administratoren"), ...seenBy.map(({ name }) => name)].join(", ") : "Alle, die es brauchen"}`
        )}
      </summary>
      <AudienceChecks
        choices={choices}
        checked={seenBy.map(({ key }) => key)}
        onChange={(seen: AudienceKey[]) =>
          onChange(
            choices.map(({ key }) => key).filter((key) => !seen.includes(key))
          )
        }
      />
      <p className="text-sm text-gray-600">
        {t(
          "Hier geht es nur um die Anzeige. Was jemand darf, steht bei den Rechten."
        )}
      </p>
    </details>
  );
};

export default HiddenFor;

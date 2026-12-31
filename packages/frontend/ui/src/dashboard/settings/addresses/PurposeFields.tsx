import {
  type Purpose,
  PURPOSES,
  type Purposes,
} from "@com.synergy/frontend-backend-dashboard/companies/domains";
import { CheckField } from "../../offers/fields";
import { useT } from "../../shared/language/useT";

/** What an own address is used for. */
export const PurposeFields = ({
  value,
  mayHaveDashboard,
  disabled,
  onChange,
}: {
  value: Purposes;
  /** Whether signing in under an own address is possible at all. */
  mayHaveDashboard: boolean;
  disabled?: boolean;
  onChange: (value: Purposes) => void;
}) => {
  const t = useT();
  return (
    <fieldset>
      <legend className="text-sm font-medium text-gray-900">
        {t("Wofür ist die Adresse?")}
      </legend>
      {(Object.keys(PURPOSES) as Purpose[]).map((purpose) => {
        const isPossible = purpose !== "dashboard" || mayHaveDashboard;
        return (
          <CheckField
            key={purpose}
            label={t(PURPOSES[purpose].label)}
            help={t(
              isPossible
                ? PURPOSES[purpose].help
                : "Noch nicht freigeschaltet. Bitte schreiben Sie SYNERGIE, wenn Sie das brauchen."
            )}
            checked={value[purpose]}
            // Taking it away always works.
            disabled={disabled || (!isPossible && !value[purpose])}
            onChange={(isOn) => onChange({ ...value, [purpose]: isOn })}
          />
        );
      })}
    </fieldset>
  );
};

export default PurposeFields;

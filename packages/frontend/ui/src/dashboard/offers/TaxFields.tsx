"use client";

import {
  Tax,
  TAX_REASONS,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { SelectField, TextField } from "./fields";
import { useT } from "../shared/language/useT";

const OWN = "own";

/** 20 %, or 0 % with the reason that has to stand on the paper. */
export const TaxFields = ({
  tax,
  error,
  paper = "dem Angebot",
  onChange,
}: {
  tax: Tax;
  error?: string;
  /** Where the reason is printed. */
  paper?: string;
  onChange: (tax: Tax) => void;
}) => {
  const t = useT();
  const known =
    tax.rate === 0
      ? Object.entries(TAX_REASONS).find(([, text]) => text === tax.reason)?.[0]
      : undefined;
  return (
    <div className="grid gap-3">
      <SelectField
        label={t("Umsatzsteuer")}
        options={{
          standard: "20 %",
          reverseCharge: t("0 %, Reverse Charge"),
          constructionWork: t("0 %, Bauleistung (§ 19 Abs. 1a UStG)"),
          [OWN]: t("0 %, anderer Grund"),
        }}
        value={tax.rate === 20 ? "standard" : (known ?? OWN)}
        error={tax.rate === 20 ? error : undefined}
        onChange={(value) =>
          onChange(
            value === "standard"
              ? { rate: 20 }
              : {
                  rate: 0,
                  reason: TAX_REASONS[value as keyof typeof TAX_REASONS] ?? "",
                }
          )
        }
      />
      {tax.rate === 0 && !known && (
        <TextField
          label={t(`Grund, steht auf ${paper}`)}
          value={tax.reason}
          maxLength={200}
          error={error}
          onChange={(reason) => onChange({ rate: 0, reason })}
        />
      )}
    </div>
  );
};

export default TaxFields;

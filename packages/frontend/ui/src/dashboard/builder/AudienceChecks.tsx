import type { AudienceKey } from "@com.synergy/frontend-backend-dashboard/builder/audiences";
import { checkClasses } from "./formClasses";

/** A tick for each role. */
export const AudienceChecks = ({
  legend,
  choices,
  checked,
  onChange,
}: {
  legend?: string;
  choices: readonly { key: AudienceKey; name: string }[];
  checked: readonly string[];
  onChange: (checked: AudienceKey[]) => void;
}) => (
  <fieldset>
    {legend && (
      <legend className="text-sm font-medium text-gray-900">{legend}</legend>
    )}
    <div className="flex flex-wrap gap-x-5">
      {choices.map(({ key, name }) => (
        <label
          key={key}
          className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
        >
          <input
            type="checkbox"
            checked={checked.includes(key)}
            onChange={(event) =>
              onChange(
                choices
                  .map((choice) => choice.key)
                  .filter((other) =>
                    other === key
                      ? event.target.checked
                      : checked.includes(other)
                  )
              )
            }
            className={checkClasses}
          />
          {name}
        </label>
      ))}
    </div>
  </fieldset>
);

export default AudienceChecks;

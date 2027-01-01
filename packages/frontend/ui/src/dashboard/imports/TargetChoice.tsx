"use client";

import {
  IMPORT_TARGETS,
  type ImportTarget,
} from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import { useT } from "../shared/language/useT";
import { focusRing } from "../shared/page/classes";

/** What is in a list; several at once, like customers with their projects. */
export const TargetChoice = ({
  label,
  allowed,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  allowed: readonly ImportTarget[];
  value: readonly ImportTarget[];
  disabled?: boolean;
  onChange: (targets: ImportTarget[]) => void;
}) => {
  const t = useT();
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-sm font-medium text-gray-900">{label}</p>
      <div className="flex flex-wrap gap-2">
        {allowed.map((target) => {
          const isChosen = value.includes(target);
          return (
            <button
              key={target}
              type="button"
              aria-pressed={isChosen}
              disabled={disabled}
              onClick={() =>
                onChange(
                  isChosen
                    ? value.filter((one) => one !== target)
                    : allowed.filter(
                        (one) => one === target || value.includes(one)
                      )
                )
              }
              className={`min-h-[44px] rounded-full border px-4 text-sm font-medium disabled:opacity-60 ${focusRing} ${
                isChosen
                  ? "border-cyan-700 bg-cyan-700 text-white"
                  : "border-gray-300 bg-white text-gray-800 hover:border-gray-400"
              }`}
            >
              {t(IMPORT_TARGETS[target].name)}
            </button>
          );
        })}
      </div>
    </div>
  );
};

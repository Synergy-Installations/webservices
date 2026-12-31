"use client";

import { useGetEquipmentQuery } from "@com.synergy/frontend-backend-dashboard/bookingApi";
import type { EquipmentEntry } from "@com.synergy/frontend-backend-dashboard/calendar/equipmentList";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useT } from "../shared/language/useT";

/** Chosen equipment that somebody else has on these days. */
export const takenOf = (
  equipment: readonly EquipmentEntry[],
  chosen: readonly string[]
): EquipmentEntry[] =>
  equipment.filter(
    (entry) => chosen.includes(entry._id) && entry.takenOn.length > 0
  );

/** All equipment and what is taken by others on the days of the job. */
export function useEquipmentFor(
  { days, submitId }: { days: string[]; submitId: string },
  { skip }: { skip: boolean }
) {
  const query = useGetEquipmentQuery(
    { days, submitId },
    { skip: skip || !days.length, refetchOnMountOrArgChange: true }
  );
  return {
    equipment: query.currentData?.data ?? [],
    isLoading: query.isFetching,
    isError: query.isError,
  };
}

/** „Geräte“: tick what the job needs; what is taken says until when. */
export const EquipmentPicker = ({
  equipment,
  chosen,
  onChange,
}: {
  equipment: readonly EquipmentEntry[];
  chosen: readonly string[];
  onChange: (chosen: string[]) => void;
}) => {
  const t = useT();
  // Retired equipment is only shown where it is still part of the job.
  const offered = equipment.filter(
    (entry) => entry.active || chosen.includes(entry._id)
  );
  if (!offered.length) return null;
  return (
    <fieldset className="mt-2 text-sm">
      <legend className="font-medium text-gray-900">{t("Geräte")}</legend>
      {offered.map((entry) => {
        const isChosen = chosen.includes(entry._id);
        const isTaken = entry.takenOn.length > 0;
        return (
          <label
            key={entry._id}
            className={`flex min-h-[44px] items-center gap-3 ${
              isTaken && !isChosen
                ? "cursor-not-allowed text-gray-500"
                : "cursor-pointer text-gray-900"
            }`}
          >
            <input
              type="checkbox"
              checked={isChosen}
              // What is chosen can always be given up.
              disabled={isTaken && !isChosen}
              onChange={() =>
                onChange(
                  isChosen
                    ? chosen.filter((id) => id !== entry._id)
                    : [...chosen, entry._id]
                )
              }
              className="h-5 w-5 shrink-0 accent-cyan-700"
            />
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ background: entry.color }}
              aria-hidden="true"
            />
            <span>
              {entry.name}
              {isTaken && (
                <span className={isChosen ? "text-red-700" : ""}>
                  {" "}
                  {t(
                    `– vergeben am ${entry.takenOn.map(formatDay).join(", ")}`
                  )}
                </span>
              )}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
};

export default EquipmentPicker;

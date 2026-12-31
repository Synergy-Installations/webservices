import {
  type RoomLevel,
  roomLevel,
  ROOMS,
  roomText,
  type RoomUsage,
  usedPercent,
} from "@com.synergy/frontend-backend-dashboard/billing/rooms";
import { useT } from "../shared/language/useT";

const BARS: Record<RoomLevel, string> = {
  ok: "bg-synergy-light-blue",
  soon: "bg-amber-500",
  full: "bg-red-600",
};

/** What is used of the plan; „bald voll“ from the operator's percentage on. */
export const UsageList = ({
  usage,
  warnPercent,
}: {
  usage: readonly RoomUsage[];
  warnPercent: number;
}) => {
  const t = useT();
  return (
    <ul className="divide-y divide-gray-100">
      {usage.map(({ room, used, most }) => {
        const level = roomLevel({ used, most }, warnPercent);
        return (
          <li key={room} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
              <span className="font-medium text-gray-900">
                {t(ROOMS[room], "Platz")}
                {room === "assistant" && (
                  <span className="font-normal text-gray-600">
                    {" "}
                    {t("diesen Monat")}
                  </span>
                )}
              </span>
              <span className="text-gray-700">
                {t(roomText(room, used))}
                {t(
                  most === null
                    ? " – ohne Grenze"
                    : ` von ${roomText(room, most)}`
                )}
              </span>
            </div>
            {most !== null && (
              <div
                aria-hidden="true"
                className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100"
              >
                <div
                  className={`h-2 rounded-full ${BARS[level]}`}
                  style={{
                    width: `${Math.min(100, usedPercent({ used, most }) ?? 0)}%`,
                  }}
                />
              </div>
            )}
            {level !== "ok" && (
              <p className="mt-1 text-sm font-medium text-amber-900">
                {t(
                  level === "full"
                    ? "Voll. Neues kommt erst wieder dazu, wenn Platz ist."
                    : "Bald voll."
                )}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default UsageList;

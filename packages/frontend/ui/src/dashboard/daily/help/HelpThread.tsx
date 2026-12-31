import type { HelpEntry } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import { formatUntil } from "@com.synergy/frontend-backend-dashboard/companies/supportRules";

/** Question and answers, the oldest first. */
export const HelpThread = ({ entries }: { entries: readonly HelpEntry[] }) => (
  <ol className="flex flex-col gap-3">
    {entries.map(({ side, name, text, at }) => (
      <li
        key={`${at}${side}`}
        className={`rounded-lg p-3 text-sm text-gray-900 ${
          side === "operator" ? "bg-cyan-50" : "bg-gray-50"
        }`}
      >
        <p className="mb-1 text-xs text-gray-600">
          <span className="font-semibold text-gray-900">
            {side === "operator" ? "SYNERGIE" : name}
          </span>
          , {formatUntil(at)}
        </p>
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </li>
    ))}
  </ol>
);

export default HelpThread;

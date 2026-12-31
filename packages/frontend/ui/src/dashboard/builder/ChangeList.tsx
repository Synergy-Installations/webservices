import { describeChange } from "../audit/auditDisplay";

export interface NamedChangeView {
  key: string;
  before: unknown;
  after: unknown;
}

const NOBODY = { users: {}, teams: {} };

/** What changed, in the words of the Änderungsprotokoll. */
export const ChangeList = ({
  changes,
  limit = 30,
}: {
  changes: readonly NamedChangeView[];
  limit?: number;
}) => (
  <ul className="space-y-1 text-sm">
    {changes.slice(0, limit).map((change, index) => {
      const { label, before, after } = describeChange(
        { field: "setting", ...change },
        NOBODY
      );
      return (
        <li key={index} className="break-words text-gray-700">
          <span className="font-medium text-gray-900">{label}:</span>{" "}
          <span className="line-through decoration-gray-400">{before}</span>
          {" → "}
          <span>{after}</span>
        </li>
      );
    })}
    {changes.length > limit && (
      <li className="text-gray-600">
        und {changes.length - limit} weitere Änderungen
      </li>
    )}
  </ul>
);

export default ChangeList;

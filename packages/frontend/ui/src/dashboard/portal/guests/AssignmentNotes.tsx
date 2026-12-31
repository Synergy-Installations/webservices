import type { AssignmentNote } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import type { AssignmentSide } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { useT } from "../../shared/language/useT";

/** Questions and answers of a job, the oldest first. */
export const AssignmentNotes = ({
  notes,
  side,
  other,
}: {
  notes: readonly AssignmentNote[];
  /** Who is looking. */
  side: AssignmentSide;
  /** Name of the other company. */
  other: string;
}) => {
  const t = useT();
  return notes.length ? (
    <ul className="mt-3 space-y-2 text-sm">
      {notes.map((note) => (
        <li key={note.at} className="rounded-lg bg-gray-50 p-3">
          <p className="text-gray-600">
            {note.side === side ? t("Sie") : other}
          </p>
          <p className="whitespace-pre-line break-words text-gray-900">
            {note.text}
          </p>
        </li>
      ))}
    </ul>
  ) : null;
};

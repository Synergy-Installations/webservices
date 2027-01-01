import type { DiagramRow } from "@com.synergy/frontend-backend-dashboard/processes/diagram";
import { BlockIcon } from "./blockLook";

const STEP = 14;

/** An „Ablauf“ from top to bottom, only to look at. */
export const ProcessDiagramView = ({
  rows,
  label,
}: {
  rows: readonly DiagramRow[];
  label: string;
}) => (
  <ol aria-label={label} className="space-y-1.5 text-sm">
    {rows.map(({ depth, kind, text, detail }, index) => (
      <li
        key={index}
        style={{ marginLeft: depth * STEP }}
        className={depth ? "border-l-2 border-gray-200 pl-2.5" : undefined}
      >
        {kind === "way" ? (
          <p className="break-words pt-1 font-medium text-gray-700">{text}:</p>
        ) : (
          <div className="flex items-start gap-2.5 rounded-lg border border-gray-200 bg-white p-2">
            <BlockIcon kind={kind} />
            <div className="min-w-0 flex-1 py-1">
              <p className="break-words text-gray-900">{text}</p>
              {detail && (
                <p className="mt-0.5 whitespace-pre-line break-words text-gray-600">
                  {detail}
                </p>
              )}
            </div>
          </div>
        )}
      </li>
    ))}
  </ol>
);

export default ProcessDiagramView;

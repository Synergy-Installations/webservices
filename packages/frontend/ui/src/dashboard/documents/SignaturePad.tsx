"use client";

import {
  isDrawn,
  PAD,
  type Stroke,
  strokePath,
} from "@com.synergy/frontend-backend-dashboard/documents/signatures";
import { Eraser } from "lucide-react";
import { useRef, useState } from "react";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Closer than that is the same point; keeps the drawing small. */
const MIN_STEP = 4;

/** The drawn name as lines, on the page and while it is drawn. */
export const SignatureLines = ({ strokes }: { strokes: readonly Stroke[] }) => (
  <g
    fill="none"
    stroke="#111827"
    strokeWidth={5}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {strokes.map((stroke, index) => (
      <path key={index} d={strokePath(stroke)} />
    ))}
  </g>
);

/** A field to sign in, with finger, pen or mouse. */
export const SignaturePad = ({
  label,
  strokes,
  hasError = false,
  disabled = false,
  onChange,
}: {
  /** Whose signature it is, e.g. „Unterschrift Kunde“. */
  label: string;
  strokes: Stroke[];
  hasError?: boolean;
  disabled?: boolean;
  onChange: (strokes: Stroke[]) => void;
}) => {
  const t = useT();
  const field = useRef<SVGSVGElement>(null);
  // The line that is being drawn right now; ends when the finger is lifted.
  const [line, setLine] = useState<Stroke | null>(null);
  const pointer = useRef<number | null>(null);

  const pointOf = (event: React.PointerEvent): [number, number] => {
    const box = field.current!.getBoundingClientRect();
    const inside = (value: number, max: number) =>
      Math.min(max, Math.max(0, Math.round(value * max)));
    return [
      inside((event.clientX - box.left) / box.width, PAD.width),
      inside((event.clientY - box.top) / box.height, PAD.height),
    ];
  };
  const end = (event: React.PointerEvent) => {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    if (line) onChange([...strokes, line]);
    setLine(null);
  };

  const shown = line ? [...strokes, line] : strokes;
  return (
    <div>
      <div
        className={`relative overflow-hidden rounded-lg border-2 bg-white ${
          hasError ? "border-red-600" : "border-gray-300"
        }`}
      >
        <svg
          ref={field}
          role="img"
          aria-label={t(
            `${label}: ${isDrawn(strokes) ? "ist gezeichnet" : "noch leer, hier zeichnen"}`
          )}
          viewBox={`0 0 ${PAD.width} ${PAD.height}`}
          // The page must not scroll while somebody signs.
          className="block w-full cursor-crosshair touch-none select-none"
          onPointerDown={(event) => {
            if (disabled || pointer.current !== null) return;
            event.preventDefault();
            pointer.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
            setLine(pointOf(event));
          }}
          onPointerMove={(event) => {
            if (pointer.current !== event.pointerId) return;
            const [x, y] = pointOf(event);
            setLine((before) => {
              if (!before) return before;
              const step = Math.hypot(
                x - before[before.length - 2],
                y - before[before.length - 1]
              );
              return step < MIN_STEP ? before : [...before, x, y];
            });
          }}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <line
            x1={40}
            x2={PAD.width - 40}
            y1={PAD.height - 70}
            y2={PAD.height - 70}
            stroke="#d1d5db"
            strokeWidth={3}
          />
          <SignatureLines strokes={shown} />
        </svg>
        {!shown.length && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-gray-500">
            {t("Hier mit dem Finger unterschreiben")}
          </span>
        )}
      </div>
      {strokes.length > 0 && !disabled && (
        <button
          type="button"
          onClick={() => onChange([])}
          className={buttonClasses("flush", "mt-1")}
        >
          <Eraser className="h-4 w-4" aria-hidden="true" />
          {t("Neu zeichnen")}
          <span className="sr-only"> ({label})</span>
        </button>
      )}
    </div>
  );
};

export default SignaturePad;

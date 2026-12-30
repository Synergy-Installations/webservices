import { Check } from "lucide-react";
import type { StepState } from "./stepStates";

const SIZES = {
  md: { circle: "h-8 w-8", check: "h-5 w-5", dot: "h-3 w-3" },
  sm: { circle: "h-6 w-6", check: "h-4 w-4", dot: "h-2 w-2" },
} as const;

/**
 * The state of a step as a shape: check, dot in a ring, empty ring. Only
 * decoration — the state stands next to it as a word.
 */
export const StepMark = ({
  state,
  size = "md",
}: {
  state: StepState | null;
  size?: keyof typeof SIZES;
}) => {
  const { circle, check, dot } = SIZES[size];
  const look =
    state === "done"
      ? "bg-green-700 text-white"
      : state === "current"
        ? "border-[3px] border-synergy-light-blue bg-white"
        : "border-2 border-gray-300 bg-white";
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center rounded-full ${circle} ${look}`}
    >
      {state === "done" && <Check className={check} strokeWidth={3} />}
      {state === "current" && (
        <span className={`rounded-full bg-synergy-light-blue ${dot}`} />
      )}
    </span>
  );
};

export default StepMark;

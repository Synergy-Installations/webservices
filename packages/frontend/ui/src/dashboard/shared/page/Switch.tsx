import { focusRing } from "./classes";
import { useT } from "../language/useT";

/** On or off, with the word next to it. Give the id of the text it belongs to. */
export const Switch = ({
  on,
  onChange,
  labelledBy,
  describedBy,
  disabled = false,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  labelledBy: string;
  describedBy?: string;
  disabled?: boolean;
}) => {
  const t = useT();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-1 disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`}
    >
      <span aria-hidden="true" className="w-7 text-right text-sm text-gray-600">
        {t(on ? "Ein" : "Aus")}
      </span>
      <span
        aria-hidden="true"
        className={`relative h-6 w-11 rounded-full transition-colors ${
          on ? "bg-cyan-700" : "bg-gray-400"
        }`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            on ? "translate-x-5" : ""
          }`}
        />
      </span>
    </button>
  );
};

export default Switch;

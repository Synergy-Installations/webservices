import { focusRing } from "../shared/page/classes";

/** A few choices next to each other, one of them chosen. */
export const ChoiceBar = <K extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly { key: K; name: string; mark?: string }[];
  value: K;
  onChange: (key: K) => void;
}) => (
  <div role="group" aria-label={label} className="mb-4 flex flex-wrap gap-2">
    {choices.map(({ key, name, mark }) => (
      <button
        key={key}
        type="button"
        aria-pressed={key === value}
        onClick={() => onChange(key)}
        className={`min-h-[44px] rounded-full border px-4 text-sm font-medium ${focusRing} ${
          key === value
            ? "border-cyan-700 bg-cyan-700 text-white"
            : "border-gray-300 bg-white text-gray-800 hover:border-gray-400"
        }`}
      >
        {name}
        {mark && <span className="ml-1.5 font-normal opacity-80">{mark}</span>}
      </button>
    ))}
  </div>
);

export default ChoiceBar;

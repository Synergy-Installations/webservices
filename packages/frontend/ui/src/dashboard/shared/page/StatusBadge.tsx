const TONES = {
  neutral: ["bg-gray-100 text-gray-800", "bg-gray-500"],
  info: ["bg-cyan-50 text-cyan-900", "bg-synergy-light-blue"],
  success: ["bg-green-50 text-green-900", "bg-green-600"],
  warning: ["bg-amber-50 text-amber-900", "bg-amber-500"],
} as const;

export type StatusTone = keyof typeof TONES;

/** A state in a word. The colour only supports the text, never replaces it. */
export const StatusBadge = ({
  tone = "neutral",
  children,
}: {
  tone?: StatusTone;
  children: React.ReactNode;
}) => {
  const [badge, dot] = TONES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-medium ${badge}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {children}
    </span>
  );
};

export default StatusBadge;

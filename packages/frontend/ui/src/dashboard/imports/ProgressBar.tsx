/** How far it is; without a number only that something happens. */
export const ProgressBar = ({ percent }: { percent: number | null }) => (
  <div
    className="h-2 overflow-hidden rounded-full bg-gray-200"
    aria-hidden="true"
  >
    <div
      className={`h-full rounded-full bg-cyan-700 transition-[width] ${percent === null ? "w-1/3 animate-pulse" : ""}`}
      style={
        percent === null ? undefined : { width: `${Math.max(3, percent)}%` }
      }
    />
  </div>
);

import type { LucideIcon } from "lucide-react";
import { useId } from "react";

/**
 * A white card with a heading: one topic of a page. `action` stands at the
 * right of the heading (a link or a button).
 */
export const Card = ({
  title,
  icon: Icon,
  action,
  highlight = false,
  className = "",
  children,
}: {
  title: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  /** The card that matters most on the page: edge in the brand blue. */
  highlight?: boolean;
  className?: string;
  children: React.ReactNode;
}) => {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={`rounded-xl border bg-white p-4 shadow-sm sm:p-5 ${
        highlight
          ? "border-gray-200 border-l-4 border-l-synergy-light-blue"
          : "border-gray-200"
      } ${className}`}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2
          id={headingId}
          className="flex min-w-0 items-center gap-2 text-base font-semibold text-gray-900"
        >
          {Icon && (
            <Icon className="h-5 w-5 shrink-0 text-gray-500" aria-hidden />
          )}
          <span className="min-w-0 break-words">{title}</span>
        </h2>
        {/* Room to tap without a taller heading. */}
        {action && <div className="-my-3 shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
};

export default Card;

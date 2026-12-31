import { unreadLabel } from "@com.synergy/frontend-backend-dashboard/messages/unread";
import { useT } from "../shared/language/useT";

/** The number of unread messages as a small blue dot; nothing at 0. */
export const UnreadBadge = ({
  count,
  className = "",
}: {
  count: number;
  className?: string;
}) => {
  const t = useT();
  return count > 0 ? (
    <span
      title={t(unreadLabel(count))}
      className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-cyan-700 px-1.5 text-xs font-semibold text-white ${className}`}
    >
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{t(unreadLabel(count))}</span>
    </span>
  ) : null;
};

export default UnreadBadge;

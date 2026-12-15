import type { LucideIcon } from "lucide-react";

/** Nothing here yet: what belongs here and, if there is one, the first step. */
export const EmptyState = ({
  icon: Icon,
  title,
  action,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) => (
  <div className="flex flex-col items-center px-4 py-8 text-center">
    {Icon && <Icon className="mb-3 h-8 w-8 text-gray-400" aria-hidden />}
    <p className="font-semibold text-gray-900">{title}</p>
    {children && (
      <div className="mt-1 max-w-prose text-sm text-gray-600">{children}</div>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export default EmptyState;

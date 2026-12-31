"use client";

import { HelpLink } from "../../daily/help/HelpLink";
import { usePageTitle } from "./usePageTitle";

/**
 * A page of the dashboard that is not part of an Anfrage: heading, one line
 * what it is for, and the content below the menu. `action` stands at the
 * right of the heading, „?“ (HelpLink) next to it.
 */
export const PageShell = ({
  title,
  intro,
  action,
  isWide = false,
  children,
}: {
  title: string;
  intro?: React.ReactNode;
  action?: React.ReactNode;
  /** Something and its preview next to each other. */
  isWide?: boolean;
  children: React.ReactNode;
}) => {
  usePageTitle(title);
  return (
    <div className="min-h-screen bg-gray-50 pt-14">
      {/* Room at the end for the button of the assistant. */}
      <main
        className={`mx-auto w-full break-words px-4 pb-24 pt-5 sm:px-6 sm:pt-6 ${
          isWide ? "max-w-7xl" : "max-w-5xl"
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-1">
            <h1 className="min-w-0 break-words text-2xl font-bold text-gray-900">
              {title}
            </h1>
            <HelpLink />
          </div>
          {action}
          {intro && (
            <div className="w-full">
              <p className="max-w-prose text-sm text-gray-600">{intro}</p>
            </div>
          )}
        </div>
        {children}
      </main>
    </div>
  );
};

export default PageShell;

"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isAppPath } from "./links";
import { useInApp } from "./useInApp";

/**
 * The app shows only the dashboard and the sign-in. If the page moves on to
 * the public website by itself, as after signing out, it goes back to the
 * dashboard, which asks for the sign-in. Links there open in the browser
 * already (openLinks.ts).
 */
export const AppGuard = () => {
  const path = usePathname() ?? "";
  const isWrong = useInApp() && !isAppPath(path);
  useEffect(() => {
    if (isWrong) location.replace("/at-AT/dashboard");
  }, [isWrong]);
  return isWrong ? (
    <div className="fixed inset-0 z-[9999] bg-white" aria-hidden="true" />
  ) : null;
};

export default AppGuard;

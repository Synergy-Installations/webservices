"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { isHandoverPath } from "./links";
import { useInApp } from "./useInApp";

/**
 * Cookie notice and tracking belong to the website: not in the app, and not
 * on the page in the browser that only signs somebody in to it.
 */
export const OnWebsite = ({ children }: { children: ReactNode }) => {
  const isHidden = useInApp();
  const path = usePathname();
  return isHidden || isHandoverPath(path ?? "") ? null : <>{children}</>;
};

export default OnWebsite;

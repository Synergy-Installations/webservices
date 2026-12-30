"use client";

import { useState, type ReactNode } from "react";

/**
 * Files in the questionnaire: the visitor sees what is on their own device
 * (`localUrl`, a "blob:" address); in the dashboard `localUrl` is the route
 * that checks the login. The storage itself never answers the browser.
 */

/** Picture of a file; `fallback` if it is not on this device (any more). */
export const OwnImage = ({
  src,
  className,
  fallback,
}: {
  src: string | undefined;
  className?: string;
  fallback: ReactNode;
}) => {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <>{fallback}</>;
  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(src)}
      className={className}
    />
  );
};

/** Saves the file under its own name. */
export function saveOwnFile(url: string, name: string): void {
  const link = document.createElement("a");
  link.href = url.startsWith("/api/") ? `${url}&download=1` : url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

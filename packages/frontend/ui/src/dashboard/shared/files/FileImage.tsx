"use client";
import { useEffect, useState, type ReactNode } from "react";
import {
  submitFileUrl,
  type SubmitFileRef,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";

/**
 * Picture of a stored file. Right after a pause the login may still be
 * renewing, so it is loaded a second time before `fallback` takes its place.
 */
export const FileImage = ({
  file,
  className,
  fallback = null,
}: {
  /** The file, or its address for files with a route of their own. */
  file: SubmitFileRef | string;
  className?: string;
  fallback?: ReactNode;
}) => {
  const url = typeof file === "string" ? file : submitFileUrl(file);
  const [failures, setFailures] = useState(0);
  const [isWaiting, setIsWaiting] = useState(false);

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setIsWaiting(false), 2000);
    return () => clearTimeout(timer);
  }, [isWaiting]);

  if (failures > 1 || isWaiting) return <>{fallback}</>;
  return (
    <img
      key={failures}
      src={failures ? `${url}&retry=1` : url}
      alt=""
      loading="lazy"
      onError={() => {
        setFailures(failures + 1);
        setIsWaiting(failures === 0);
      }}
      className={className}
    />
  );
};

export default FileImage;

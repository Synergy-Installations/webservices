import { useEffect, useRef, useState } from "react";
import { releasePreviews, type UploadFile } from "./uploads";

/** The files of an upload field; their pictures are freed at the end. */
export function useUploadFiles(initial: UploadFile[] = []) {
  const [files, setFiles] = useState(initial);
  const latest = useRef(files);
  latest.current = files;
  useEffect(() => () => releasePreviews(latest.current), []);
  return [files, setFiles] as const;
}

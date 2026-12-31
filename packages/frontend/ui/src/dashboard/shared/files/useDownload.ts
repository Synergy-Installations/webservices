import { useState } from "react";
import { saveOnDevice } from "../../../app/openLinks";
import { companyHeaders } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import { problemOf } from "../../offers/problem";
import { apiPath } from "@com.synergy/frontend-backend-dashboard/language/languages";

/** Saves something that is already here on the device. */
export function saveBlob(blob: Blob, name: string): void {
  if (saveOnDevice(blob, name)) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Safari still reads it after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Loads a file the server makes and saves it on the device; says why if that
 * fails, which a plain link could not.
 */
export function useDownload(failed: string) {
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const open = async (url: string, name: string) => {
    if (isBusy) return;
    setIsBusy(true);
    setProblem(null);
    try {
      const response = await fetch(apiPath(url), { headers: companyHeaders() });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setProblem(problemOf({ status: response.status, data }).message);
        return;
      }
      saveBlob(await response.blob(), name);
    } catch {
      setProblem(failed);
    } finally {
      setIsBusy(false);
    }
  };
  return { open, isBusy, problem };
}

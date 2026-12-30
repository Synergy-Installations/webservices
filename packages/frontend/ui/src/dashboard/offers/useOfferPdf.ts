import { useState } from "react";
import { problemOf } from "./problem";

/** Makes the PDF and saves it on the device; says why if that fails. */
export function useOfferPdf(submitId: string) {
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const open = async (offerId: string, name: string) => {
    if (isBusy) return;
    setIsBusy(true);
    setProblem(null);
    try {
      const response = await fetch(
        `/api/dashboard/submits/${submitId}/offers/${offerId}/pdf`
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setProblem(problemOf({ status: response.status, data }).message);
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      // Safari still reads it after the click.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setProblem(
        "Das PDF ließ sich nicht laden. Bitte gleich noch einmal versuchen."
      );
    } finally {
      setIsBusy(false);
    }
  };
  return { open, isBusy, problem };
}

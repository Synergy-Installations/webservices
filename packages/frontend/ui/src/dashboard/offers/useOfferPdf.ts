import { useDownload } from "../shared/files/useDownload";

/** Makes the PDF and saves it on the device; says why if that fails. */
export function useOfferPdf(submitId: string) {
  const { open, ...state } = useDownload(
    "Das PDF ließ sich nicht laden. Bitte gleich noch einmal versuchen."
  );
  return {
    ...state,
    open: (offerId: string, name: string) =>
      open(`/api/dashboard/submits/${submitId}/offers/${offerId}/pdf`, name),
  };
}

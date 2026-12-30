import { SubmitOverview } from "@com.synergy/frontend-ui/SubmitOverview";

/** „Übersicht“, the first page of an Anfrage. */
export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return (
    <SubmitOverview
      params={params}
      STORAGE_ZONE_NAME={process.env.STORAGE_ZONE_NAME}
    />
  );
}

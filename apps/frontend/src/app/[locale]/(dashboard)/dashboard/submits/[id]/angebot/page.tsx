import { SubmitOffer } from "@com.synergy/frontend-ui/offers/SubmitOffer";

export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <SubmitOffer params={params} />;
}

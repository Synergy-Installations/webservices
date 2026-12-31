import { SubmitWork } from "@com.synergy/frontend-ui/orders/SubmitWork";

export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <SubmitWork params={params} />;
}

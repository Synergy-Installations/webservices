import StepSubmitAssets from "@com.synergy/frontend-ui/StepSubmitAssets";

export default function Page({
  params,
}: {
  params: { id: string; stepId: string };
}): JSX.Element {
  return <StepSubmitAssets params={params} />;
}

import SubmitMembers from "@com.synergy/frontend-ui/SubmitMembers";

export default function Page({
  params,
}: {
  params: { id: string; stepId: string };
}): JSX.Element {
  return <SubmitMembers params={params} />;
}

import { SubmitPapers } from "@com.synergy/frontend-ui/documents/SubmitPapers";

export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <SubmitPapers params={params} />;
}

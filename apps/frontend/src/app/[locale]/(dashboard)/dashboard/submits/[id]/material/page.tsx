import { SubmitMaterial } from "@com.synergy/frontend-ui/material/SubmitMaterial";

export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <SubmitMaterial params={params} />;
}

import { PvConfiguratorEditorPage } from "@com.synergy/frontend-ui/forms/pv/PvConfiguratorEditorPage";

export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <PvConfiguratorEditorPage id={params.id} />;
}

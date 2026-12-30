import VaultSubmitAssets from "@com.synergy/frontend-ui/VaultSubmitAssets";

export default function Page({
  params,
}: {
  params: { id: string; vaultId: string };
}): JSX.Element {
  return <VaultSubmitAssets params={params} />;
}

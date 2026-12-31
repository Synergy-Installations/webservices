import { FormEditorPage } from "@com.synergy/frontend-ui/forms/FormEditorPage";

export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <FormEditorPage id={params.id} />;
}

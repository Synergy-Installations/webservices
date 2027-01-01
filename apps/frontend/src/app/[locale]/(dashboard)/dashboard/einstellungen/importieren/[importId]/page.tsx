import { ImportPage } from "@com.synergy/frontend-ui/imports/ImportPage";

/** One import of the list, below the section „Importieren“. */
export default function Page({
  params: { importId },
}: {
  params: { importId: string };
}): JSX.Element {
  return <ImportPage id={importId} />;
}

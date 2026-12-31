import { CompanyDetail } from "@com.synergy/frontend-ui/operator/CompanyDetail";

/** One company of the list, below the section „Firmen“. */
export default function Page({
  params: { id },
}: {
  params: { id: string };
}): JSX.Element {
  return <CompanyDetail id={id} />;
}

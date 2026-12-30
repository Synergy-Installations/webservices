import { SubmitClosing } from "@com.synergy/frontend-ui/closing/SubmitClosing";

/** „Abschluss“: check, comparison with the offer and the invoices. */
export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <SubmitClosing params={params} />;
}

import { ContactPage } from "@com.synergy/frontend-ui/daily/ContactPage";

export default function Page({
  params,
}: {
  params: { contactId: string };
}): JSX.Element {
  return <ContactPage contactId={params.contactId} />;
}

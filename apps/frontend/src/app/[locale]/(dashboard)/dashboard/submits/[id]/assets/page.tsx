import { redirect } from "next/navigation";

/** Old address, still in bookmarks and mails: moved to „Dateien“. */
export default function Page({
  params,
}: {
  params: { locale: string; id: string };
}) {
  redirect(`/${params.locale}/dashboard/submits/${params.id}/vaults`);
}

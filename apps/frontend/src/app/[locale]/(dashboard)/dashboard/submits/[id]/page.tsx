import { redirect } from "next/navigation";

/**
 * `/dashboard/submits/<id>` had no page of its own and answered with 404 —
 * e.g. when the URL was shortened by hand or shared without the tab. The
 * project view starts with the steps tab, so the bare URL goes there.
 */
export default function Page({
  params,
}: {
  params: { locale: string; id: string };
}): never {
  redirect(
    `/${encodeURIComponent(params.locale)}/dashboard/submits/${encodeURIComponent(params.id)}/steps`
  );
}

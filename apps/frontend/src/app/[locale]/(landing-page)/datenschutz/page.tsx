import type { Metadata } from "next";
import { pageMetadata } from "../seo";
import DatenschutzPage from "@com.synergy/frontend-ui/DatenschutzPage";
import { noticeForPage } from "@com.synergy/frontend-backend-dashboard/storage/uploadNoticeStore";
import { publicPage } from "../../../../lib/company";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  return pageMetadata("datenschutz", locale, "https://synergie.cc/datenschutz");
}

/** How long uploaded files stay is asked for every visit. */
export const dynamic = "force-dynamic";

export default async function Page() {
  const { notice } = await publicPage(noticeForPage);
  return <DatenschutzPage uploadNotice={notice} />;
}

import type { Metadata } from "next";
import { pageMetadata } from "../seo";
import { ContactBlocks } from "@com.synergy/frontend-ui/ContactBlocks";
import { ContactCommunity } from "@com.synergy/frontend-ui/ContactCommunity";
import { Form } from "@com.synergy/frontend-ui/Form";
import Funnel from "@com.synergy/frontend-ui/Funnel";
import FunnelLayout from "@com.synergy/frontend-ui/FunnelLayout";
import RichText from "@com.synergy/frontend-ui/RichText";
import { noticeForPage } from "@com.synergy/frontend-backend-dashboard/storage/uploadNoticeStore";
import { publicPage } from "../../../../lib/company";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  return pageMetadata("montageBuchen", locale, "https://synergie.cc/contact-us-funnel");
}

/** The notice about uploaded files is made for every visit, and signed. */
export const dynamic = "force-dynamic";

export default async function Page(): Promise<JSX.Element> {
  const uploadNotice = await publicPage(noticeForPage);

  return (
    <FunnelLayout>
      <Funnel uploadNotice={uploadNotice} />
    </FunnelLayout>
  );
}

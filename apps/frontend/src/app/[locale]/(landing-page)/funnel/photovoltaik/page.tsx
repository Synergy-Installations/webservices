import { ContactBlocks } from "@com.synergy/frontend-ui/ContactBlocks";
import { ContactCommunity } from "@com.synergy/frontend-ui/ContactCommunity";
import { Form } from "@com.synergy/frontend-ui/Form";
import Funnel from "@com.synergy/frontend-ui/Funnel";
import FunnelLayout from "@com.synergy/frontend-ui/FunnelLayout";
import RichText from "@com.synergy/frontend-ui/RichText";
import { Metadata } from "next";
import { noticeForPage } from "@com.synergy/frontend-backend-dashboard/storage/uploadNoticeStore";
import { publicPage } from "../../../../../lib/company";

export const metadata: Metadata = {
  title: "Kontakt – Synergie Montagen Riegler GmbH",
  description:
    "Kontaktieren Sie uns: Büro Wien, Telefon +43 664 244 87 42, office@synergie.cc – Ihr Fachbetrieb für nachhaltige Haustechnik.",
  keywords: [
    "Kontakt",
    "Wien",
    "Anfrage",
    "Telefon",
    "E-Mail",
    "Synergie Montagen",
  ],
  alternates: {
    canonical: "https://synergie.cc/funnel/photovoltaik",
  },
};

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

import type { Metadata } from "next";
import ThankYou from "@com.synergy/frontend-ui/ThankYou";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  return {
    title: locale === "en" ? "Thank you" : "Vielen Dank",
    // Bestätigungsseite nicht bei Google anzeigen
    robots: { index: false, follow: true },
  };
}

export default function Page() {
  return <ThankYou />;
}

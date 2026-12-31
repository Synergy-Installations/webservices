import type { Metadata } from "next";
import { loadFormPage, OwnForm, type OwnFormParams } from "./_OwnForm";

// A visit begins anew every time.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params: { company, slug },
}: OwnFormParams): Promise<Metadata> {
  const page = await loadFormPage(company, slug, false);
  return {
    title: page
      ? [page.definition.title, page.company.name].filter(Boolean).join(" – ")
      : "Fragebogen",
    description: "",
    robots: { index: false, follow: false },
  };
}

/** An own questionnaire of a company, open for everybody with the link. */
export default function Page(props: OwnFormParams) {
  return <OwnForm {...props} isEmbedded={false} />;
}

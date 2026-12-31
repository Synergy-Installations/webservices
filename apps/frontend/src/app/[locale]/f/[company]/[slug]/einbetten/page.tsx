import { OwnForm, type OwnFormParams } from "../_OwnForm";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Fragebogen",
  robots: { index: false, follow: false },
};

/** Only the questionnaire, for the website of the company. */
export default function Page(props: OwnFormParams) {
  return <OwnForm {...props} isEmbedded />;
}

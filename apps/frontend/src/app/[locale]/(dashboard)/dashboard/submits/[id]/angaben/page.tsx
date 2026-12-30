import { SubmitAnswers } from "@com.synergy/frontend-ui/SubmitAnswers";

/** „Alle Angaben“: the answers of the questionnaire. */
export default function Page({
  params,
}: {
  params: { id: string };
}): JSX.Element {
  return <SubmitAnswers params={params} />;
}

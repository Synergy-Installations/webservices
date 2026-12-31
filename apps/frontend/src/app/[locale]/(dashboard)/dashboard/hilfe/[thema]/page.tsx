import { HelpTopicPage } from "@com.synergy/frontend-ui/daily/HelpTopicPage";

export default function Page({
  params,
}: {
  params: { thema: string };
}): JSX.Element {
  return <HelpTopicPage topicKey={params.thema} />;
}

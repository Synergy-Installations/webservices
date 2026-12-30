import { ChatSubmitMessages } from "@com.synergy/frontend-ui/ChatSubmitMessages";

export default function Page({
  params,
}: {
  params: { id: string; chatId: string };
}): JSX.Element {
  return <ChatSubmitMessages params={params} />;
}

import AssistantChat from "../../db/models/assistantChat";
import AssistantUpload from "../../db/models/assistantUpload";
import { askForRemoval } from "../../storage/fileRemoval";

/**
 * Somebody left the company of the frame: what they talked about there with
 * the assistant goes, and the files they had not sorted yet. Server only.
 */
export async function leaveAssistant(ownerId: string): Promise<void> {
  const waiting = await AssistantUpload.find(
    { ownerId, state: { $ne: "placed" } },
    "filePath"
  ).lean<{ filePath: string }[]>();
  await AssistantUpload.deleteMany({ ownerId });
  await AssistantChat.deleteMany({ ownerId });
  if (waiting.length) {
    await askForRemoval(waiting.map(({ filePath }) => filePath));
  }
}

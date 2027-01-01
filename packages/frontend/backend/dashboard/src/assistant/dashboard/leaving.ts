import AssistantChat from "../../db/models/assistantChat";
import AssistantPastChat from "../../db/models/assistantPastChat";
import AssistantUpload from "../../db/models/assistantUpload";
import { askForRemoval } from "../../storage/fileRemoval";
import { keepForOffice } from "../officeReads";

/**
 * Somebody left the company of the frame: what they talked about there with
 * the assistant goes, and the files they had not sorted yet. What the office
 * may read of conversations about projects stays. Server only.
 */
export async function leaveAssistant(ownerId: string): Promise<void> {
  const isSomeKept = await keepForOffice(ownerId);
  const waiting = await AssistantUpload.find(
    { ownerId, state: { $ne: "placed" } },
    "filePath"
  ).lean<{ filePath: string }[]>();
  await AssistantUpload.deleteMany({
    ownerId,
    // What was sorted can still be named in what stays.
    ...(isSomeKept ? { state: { $ne: "placed" } } : {}),
  });
  await AssistantChat.deleteMany({ ownerId });
  await AssistantPastChat.deleteMany({ ownerId, leftAt: null });
  if (waiting.length) {
    await askForRemoval(waiting.map(({ filePath }) => filePath));
  }
}

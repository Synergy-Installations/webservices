"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { KeepingCard } from "../assistant/KeepingFields";
import { AssistantKnowledge } from "../builder/AssistantKnowledge";
import { AiUsage } from "./AiUsage";

/**
 * „Claude“: what it should know, how long conversations are kept, and how
 * often it was asked.
 */
export const ClaudeSettings = () => {
  const { isOn } = useFeatures();
  return (
    <>
      {isOn("assistantKnowledge") && <AssistantKnowledge />}
      {/* Also when it is off: what was said before is still there. */}
      <KeepingCard />
      <AiUsage />
    </>
  );
};

export default ClaudeSettings;

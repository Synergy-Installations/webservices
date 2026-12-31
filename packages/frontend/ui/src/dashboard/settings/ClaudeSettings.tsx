"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { AssistantKnowledge } from "../builder/AssistantKnowledge";
import { AiUsage } from "./AiUsage";

/** „Claude“: what it should know, and how often it was asked. */
export const ClaudeSettings = () => {
  const { isOn } = useFeatures();
  return (
    <>
      {isOn("assistantKnowledge") && <AssistantKnowledge />}
      <AiUsage />
    </>
  );
};

export default ClaudeSettings;

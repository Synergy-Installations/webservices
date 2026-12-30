"use client";

import MessageSubmit from "../messages/MessageSubmit";
import StepsListSidecar from "./layout/StepsListSidecar";

/* eslint-disable-next-line */
export interface StepsSubmitMessagesProps {
  params: { id: string; stepId: string };
}

export const StepsSubmitMessages = (props: StepsSubmitMessagesProps) => {
  const { params } = props;

  return (
    <StepsListSidecar params={params} fill>
      {/* The key: a half-written message stays in its step. */}
      <MessageSubmit key={params.stepId} params={params} />
    </StepsListSidecar>
  );
};

export default StepsSubmitMessages;

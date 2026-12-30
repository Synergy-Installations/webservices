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
      <MessageSubmit
        params={params}
        // On a phone the browser bar covers the end of the screen.
        style={{ addMessageFormClassName: "max-md:pb-16" }}
      />
    </StepsListSidecar>
  );
};

export default StepsSubmitMessages;

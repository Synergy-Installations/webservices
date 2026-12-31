"use client";

import { SubmitPage } from "../../submits/detail/SubmitPage";
import { SubmitSingle } from "../../submits/SubmitSingle";
import { SingleSubmitTabs } from "../../submits/tabs/SingleSubmitTabs";
import { StepHead } from "../StepHead";
import { StepPrevNext, StepSideList } from "../StepNav";
import { SingleStepTabs } from "../tabs/SingleStepTabs";

/* eslint-disable-next-line */
export interface StepsListSidecarProps {
  children?: React.ReactNode;
  params: { id: string; stepId: string };
  /**
   * The content fills the rest of the screen and scrolls by itself (the
   * messages). Otherwise the whole page scrolls.
   */
  fill?: boolean;
}

/**
 * The frame of every page of one step: on a wide screen the other steps at
 * the left, then the step itself with its parts. On a phone only the step.
 */
export const StepsListSidecar = ({
  children,
  params,
  fill = false,
}: StepsListSidecarProps) => {
  const card = "rounded-xl border border-gray-200 bg-white shadow-sm";
  const body = (
    <div
      className={`lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6 ${
        fill ? "flex min-h-0 flex-1 flex-col lg:grid-rows-[minmax(0,1fr)]" : ""
      }`}
    >
      <aside
        className={`hidden lg:block ${fill ? "min-h-0 overflow-y-auto" : ""}`}
      >
        <StepSideList params={params} />
      </aside>
      {fill ? (
        <div className={`flex min-h-0 flex-1 flex-col ${card}`}>
          <div className="shrink-0 px-4 pt-1 sm:px-5">
            <StepHead params={params} compact />
            <SingleStepTabs params={params} />
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-between pt-3">
            {children}
          </div>
        </div>
      ) : (
        <div className="min-w-0">
          <div className={card}>
            <div className="px-4 pt-1 sm:px-5">
              <StepHead params={params} />
              <SingleStepTabs params={params} />
            </div>
            <div className="p-4 sm:p-5">{children}</div>
          </div>
          <StepPrevNext params={params} />
        </div>
      )}
    </div>
  );

  if (!fill) return <SubmitPage submitId={params.id}>{body}</SubmitPage>;

  return (
    <div className="flex h-full flex-col bg-gray-50">
      <SubmitSingle params={{ id: params.id }} />
      <SingleSubmitTabs params={{ id: params.id }} />
      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 py-3 sm:px-6">
        {body}
      </main>
    </div>
  );
};

export default StepsListSidecar;

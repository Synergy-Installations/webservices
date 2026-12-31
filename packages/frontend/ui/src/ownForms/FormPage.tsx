"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  EMBED_MESSAGE,
  type FrameMessage,
  isAsking,
} from "@com.synergy/frontend-backend-dashboard/forms/embed";
import { FORM_BACKGROUNDS } from "@com.synergy/frontend-backend-dashboard/forms/look";
import { FormRunner, type FormRunnerProps } from "./FormRunner";
import { formServer } from "./formServer";

/** Everything the page of a questionnaire gets from the server. */
export interface FormPageProps
  extends Pick<
    FormRunnerProps,
    "definition" | "company" | "today" | "maxFileMb"
  > {
  /** Where its routes are. */
  api: string;
  /** Signed; says which version somebody began. See forms/visit.ts. */
  visit: string;
  /** Websites that show it inside; null: this is the page of its own. */
  embeddedOn: string[] | null;
}

/** An own questionnaire for visitors, as a page or inside another website. */
export const FormPage = ({
  api,
  visit,
  embeddedOn,
  ...form
}: FormPageProps) => {
  const server = useMemo(() => formServer(api, visit), [api, visit]);
  const frame = useRef<HTMLDivElement>(null);
  const tell = useHeight(frame, embeddedOn);
  const background = FORM_BACKGROUNDS[form.definition.look.background].color;

  return (
    <div
      ref={frame}
      className={embeddedOn ? undefined : "min-h-screen"}
      style={
        embeddedOn
          ? undefined
          : { background: background === "transparent" ? "#fff" : background }
      }
    >
      <FormRunner
        {...form}
        server={server}
        onStep={() => {
          if (embeddedOn) tell(true);
          else frame.current?.scrollIntoView({ block: "start" });
        }}
        onLeave={leave}
      />
    </div>
  );
};

/** Out of the frame too; if the browser says no, the button is there. */
const leave = (url: string) => {
  try {
    (window.top ?? window).location.href = url;
  } catch (error) {
    console.info("FORM_REDIRECT_BLOCKED", error);
  }
};

/**
 * Tells the website around it how high the questionnaire is. Only a website
 * that is on the list gets an answer, and only after it asked: its address
 * comes from the browser, not from the message.
 */
function useHeight(
  frame: React.RefObject<HTMLDivElement>,
  origins: string[] | null
): (top?: boolean) => void {
  const asker = useRef<string | null>(null);
  const tell = useRef((top = false) => {
    if (!asker.current || !frame.current) return;
    const message: FrameMessage = {
      type: EMBED_MESSAGE,
      height: Math.ceil(frame.current.getBoundingClientRect().height),
      top,
    };
    window.parent.postMessage(message, asker.current);
  });

  useEffect(() => {
    const element = frame.current;
    if (!origins || !element || window.parent === window) return;
    const listen = (event: MessageEvent) => {
      if (event.source !== window.parent || !isAsking(event, origins)) return;
      asker.current = event.origin;
      tell.current();
    };
    window.addEventListener("message", listen);
    const watcher = new ResizeObserver(() => tell.current());
    watcher.observe(element);
    return () => {
      window.removeEventListener("message", listen);
      watcher.disconnect();
    };
  }, [frame, origins]);

  return tell.current;
}

export default FormPage;

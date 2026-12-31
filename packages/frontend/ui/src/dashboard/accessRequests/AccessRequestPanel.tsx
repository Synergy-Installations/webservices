"use client";

import { useState } from "react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { CheckCircle2, Clock, Lock, Send, XCircle } from "lucide-react";
import {
  useGetOwnAccessRequestQuery,
  useRequestAccessMutation,
} from "@com.synergy/frontend-backend-dashboard/accessRequestApi";
import { describeOwnRequest, requestErrorText } from "./accessRequestDisplay";
import { useT } from "../shared/language/useT";

const MESSAGE_MAX_LENGTH = 500;

const TONE = {
  ask: {
    icon: Lock,
    ring: "bg-synergy-light-blue/10 text-cyan-700",
  },
  waiting: { icon: Clock, ring: "bg-amber-50 text-amber-600" },
  declined: { icon: XCircle, ring: "bg-red-50 text-red-600" },
  granted: { icon: CheckCircle2, ring: "bg-green-50 text-green-600" },
} as const;

/**
 * Shown instead of a project the logged-in user may not open: why, and
 * "Zugriff beantragen" with an optional note. Afterwards it shows how the
 * request stands. Nothing about the project itself is shown.
 */
export const AccessRequestPanel = ({
  submitId,
  onAccess,
}: {
  submitId: string;
  /** Load the project again once the person is let in. */
  onAccess: () => void;
}) => {
  const t = useT();
  const { data, isLoading, error } = useGetOwnAccessRequestQuery(submitId);
  const [requestAccess, { isLoading: isSending }] = useRequestAccessMutation();
  const [message, setMessage] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);

  const state = data?.data;
  const view = state ? describeOwnRequest(state) : null;
  const tone = TONE[view?.tone ?? "ask"];
  const Icon = tone.icon;

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setSendError(null);
    const result = await requestAccess({ submitId, message });
    if ("error" in result) {
      setSendError(requestErrorText(result.error));
    } else {
      setMessage("");
    }
  };

  return (
    <div className="mx-auto mt-20 w-full max-w-lg p-4">
      <div className="rounded-2xl border border-synergy-light-grey bg-white p-6 shadow-sm">
        {isLoading ? (
          <div className="animate-pulse space-y-3" aria-busy="true">
            <div className="h-12 w-12 rounded-full bg-gray-200"></div>
            <div className="h-5 w-2/3 rounded bg-gray-200"></div>
            <div className="h-4 w-full rounded bg-gray-200"></div>
            <span className="sr-only">{t("Wird geladen…")}</span>
          </div>
        ) : error || !view ? (
          <div className="flex flex-col gap-3">
            <p className="font-semibold text-gray-900">
              {t("Sie haben keinen Zugriff auf dieses Projekt.")}
            </p>
            <p className="text-sm text-gray-600">
              {t(requestErrorText(error))}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-full ${tone.ring}`}
            >
              <Icon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                {t(view.title)}
              </h1>
              <p className="mt-1 text-sm text-gray-600" aria-live="polite">
                {t(view.text)}
              </p>
            </div>

            {view.tone === "granted" && (
              <button
                type="button"
                onClick={onAccess}
                className="inline-flex w-max items-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-800 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
              >
                {t("Projekt öffnen")}
              </button>
            )}

            {view.canRequest && (
              <form onSubmit={send} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-gray-700">
                    {t("Nachricht (freiwillig)")}
                  </span>
                  <textarea
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    rows={3}
                    maxLength={MESSAGE_MAX_LENGTH}
                    placeholder={t(
                      "Zum Beispiel: Wer Sie sind und wobei Sie mitarbeiten."
                    )}
                    className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm focus:border-synergy-light-blue focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
                  />
                  <span className="self-end text-xs text-gray-600">
                    {message.length} / {MESSAGE_MAX_LENGTH}
                  </span>
                </label>
                {sendError && (
                  <p className="text-sm text-red-600" role="alert">
                    {t(sendError)}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isSending}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-cyan-800 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {t(isSending ? "Wird gesendet…" : "Zugriff beantragen")}
                </button>
              </form>
            )}
          </div>
        )}

        <div className="mt-6 border-t border-synergy-light-grey pt-4 text-sm">
          <Link href="/dashboard" className="text-cyan-700 hover:underline">
            {t("Zur Übersicht")}
          </Link>
        </div>
      </div>
    </div>
  );
};

export default AccessRequestPanel;

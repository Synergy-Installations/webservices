"use client";

import { useState } from "react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Check, UserPlus, X } from "lucide-react";
import {
  AccessDecision,
  AccessRequestListItem,
  useDecideAccessRequestMutation,
  useGetAccessRequestsQuery,
} from "@com.synergy/frontend-backend-dashboard/accessRequestApi";
import { requestErrorText, timeAgo } from "./accessRequestDisplay";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

type Notice = { tone: "success" | "error"; text: string };

/**
 * Open requests for access ("Anträge auf Zugriff") on the dashboard
 * overview, for the admin and members with "Rechte zuteilen": who asks for
 * which project, with their note, and "Bestätigen" / "Ablehnen". Shows
 * nothing when there is nothing to decide.
 */
export const AccessRequestsCard = ({
  className = "",
}: {
  className?: string;
}) => {
  const t = useT();
  const { data } = useGetAccessRequestsQuery();
  const [decide] = useDecideAccessRequestMutation();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const requests = data?.data ?? [];
  if (!requests.length && !notice) return null;

  const onDecide = async (
    request: AccessRequestListItem,
    decision: AccessDecision
  ) => {
    setBusy(`${request._id}:${decision}`);
    setNotice(null);
    const result = await decide({
      requestId: request._id,
      submitId: request.submitId,
      decision,
    });
    setBusy(null);
    setNotice(
      "error" in result
        ? { tone: "error", text: requestErrorText(result.error) }
        : { tone: "success", text: result.data.data.message }
    );
  };

  const now = new Date();

  return (
    <section
      aria-labelledby="access-requests-title"
      className={`rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-sm ${className}`}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <UserPlus className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h2
            id="access-requests-title"
            className="text-base font-semibold text-gray-900"
          >
            {t("Anträge auf Zugriff")}
          </h2>
          <p className="text-xs text-gray-600">
            {t("Bestätigt, darf die Person im Projekt lesen und schreiben.")}
          </p>
        </div>
        {requests.length > 0 && (
          <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-sm font-semibold text-white">
            {requests.length}
          </span>
        )}
      </div>

      {notice && (
        <p
          role="status"
          className={`mt-3 rounded-lg px-3 py-2 text-sm ${
            notice.tone === "success"
              ? "bg-green-50 text-green-800"
              : "bg-red-50 text-red-700"
          }`}
        >
          {t(notice.text)}
        </p>
      )}

      {requests.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {requests.map((request) => (
            <li
              key={request._id}
              className="flex flex-col gap-3 rounded-xl border border-white bg-white p-3 shadow-sm sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 text-sm">
                <p className="text-gray-900">
                  {inParts(
                    t(
                      `<1>${request.requester.name || request.requester.emailAddress}</1> möchte im Projekt <2>${request.projectName}</2> mitarbeiten.`
                    ),
                    (name) => (
                      <span className="font-semibold">{name}</span>
                    ),
                    (project) => (
                      <Link
                        href={`/dashboard/submits/${request.submitId}/steps`}
                        className="font-medium text-cyan-700 hover:underline"
                      >
                        {project}
                      </Link>
                    )
                  )}
                </p>
                <p className="mt-0.5 text-xs text-gray-500">
                  {request.requester.name && (
                    <>{request.requester.emailAddress} · </>
                  )}
                  {request.company && <>{request.company.name} · </>}
                  {t(timeAgo(request.requestedAt, now))}
                </p>
                {request.message && (
                  <p className="mt-2 whitespace-pre-line border-l-2 border-amber-200 pl-2 text-gray-700">
                    {request.message}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => onDecide(request, "approve")}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-800 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t(
                    busy === `${request._id}:approve` ? "…" : "Bestätigen",
                    "Antrag"
                  )}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => onDecide(request, "reject")}
                  className="inline-flex items-center gap-1 rounded-lg border border-synergy-light-grey bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  {t(busy === `${request._id}:reject` ? "…" : "Ablehnen")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default AccessRequestsCard;

"use client";

import {
  signedPdfUrl,
  useSendSignedMutation,
} from "@com.synergy/frontend-backend-dashboard/api/signatures";
import type { SignedRow } from "@com.synergy/frontend-backend-dashboard/documents/signatures";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { FileText, Send } from "lucide-react";
import { useState } from "react";
import { MoreMenu, ProblemText } from "../offers/fields";
import { problemOf } from "../offers/problem";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** What is signed: who, when, and the PDF. */
export const SignedList = ({
  submitId,
  rows,
  maySend = false,
}: {
  submitId: string;
  rows: readonly SignedRow[];
  maySend?: boolean;
}) => {
  const t = useT();
  const [send, sending] = useSendSignedMutation();
  const [said, setSaid] = useState<{ id: string; text: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <ul className="divide-y divide-gray-100">
      {rows.map((row) => (
        <li key={row._id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 basis-56">
              <p className="break-words font-medium text-gray-900">
                {row.title}
              </p>
              <p className="break-words text-sm text-gray-600">
                {t(
                  `Unterschrieben am ${formatDay(todayInVienna(new Date(row.signedAt)))} von ${row.names.join(` ${t("und")} `)}`
                )}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <a
                href={signedPdfUrl(submitId, row._id)}
                target="_blank"
                rel="noreferrer"
                className={buttonClasses("secondary")}
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                {t("PDF")}
                <span className="sr-only">
                  {" "}
                  {t("zu")} {row.title}
                </span>
              </a>
              {maySend && (
                <MoreMenu
                  about={row.title}
                  disabled={sending.isLoading}
                  actions={[
                    {
                      label: t("PDF noch einmal an beide senden"),
                      icon: Send,
                      onClick: async () => {
                        setSaid(null);
                        setProblem(null);
                        const result = await send({
                          submitId,
                          signedId: row._id,
                        });
                        if ("error" in result) {
                          setProblem(problemOf(result.error).message);
                          return;
                        }
                        const { problems = [] } = result.data.data;
                        setProblem(problems.join(" ") || null);
                        if (!problems.length) {
                          setSaid({ id: row._id, text: t("Gesendet.") });
                        }
                      },
                    },
                  ]}
                />
              )}
            </div>
          </div>
          {said?.id === row._id && (
            <p role="status" className="mt-1 text-sm text-green-800">
              {t(said.text)}
            </p>
          )}
        </li>
      ))}
      <ProblemText className="pt-2">{t(problem)}</ProblemText>
    </ul>
  );
};

export default SignedList;

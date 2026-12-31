"use client";

import {
  type PaperView,
  useGetPaperQuery,
  useGetPapersQuery,
  useOpenPaperMutation,
} from "@com.synergy/frontend-backend-dashboard/api/papers";
import {
  PAPER_KINDS,
  type PaperKind,
} from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { ClipboardList } from "lucide-react";
import { useState } from "react";
import { answerText } from "../orders/answerText";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { LoadState } from "./LoadState";
import { PaperEditor } from "./PaperEditor";
import { PaperReader } from "./PaperReader";
import { useT } from "../shared/language/useT";

const OpenPaper = ({
  submitId,
  paperId,
  onClose,
  onNewVersion,
}: {
  submitId: string;
  paperId: string;
  onClose: () => void;
  onNewVersion: (kind: PaperKind) => void;
}) => {
  const { data, isFetching, error, refetch } = useGetPaperQuery(
    { submitId, paperId },
    // The editor keeps what is typed; it starts from the newest state.
    { refetchOnMountOrArgChange: true }
  );
  // Only the first load: a later one must not throw away what is typed.
  const [paper, setPaper] = useState<PaperView | null>(null);
  if (!paper && data && !isFetching && data.data._id === paperId) {
    setPaper(data.data);
  }
  if (!paper) {
    return (
      <LoadState isLoading={isFetching || !error} onRetry={() => refetch()} />
    );
  }
  return paper.state === "draft" && paper.mayManage ? (
    <PaperEditor submitId={submitId} paper={paper} onClose={onClose} />
  ) : (
    <PaperReader
      submitId={submitId}
      paper={paper}
      onClose={onClose}
      onNewVersion={() => onNewVersion(paper.kind)}
    />
  );
};

/**
 * The papers for the site. `openId`: the one that is open; then nothing else
 * of the tab is shown.
 */
export const PapersCard = ({
  submitId,
  openId,
  onOpen,
}: {
  submitId: string;
  openId: string | null;
  onOpen: (paperId: string | null) => void;
}) => {
  const t = useT();
  const { data, isLoading, error, refetch } = useGetPapersQuery(submitId, {
    refetchOnMountOrArgChange: true,
  });
  const [start, starting] = useOpenPaperMutation();

  const write = async (kind: PaperKind) => {
    const result = await start({ submitId, kind });
    if ("data" in result && result.data) onOpen(result.data.data._id);
  };
  const failed = starting.error ? (
    <p role="alert" className="mt-3 text-sm text-red-700">
      {t(answerText(starting.error))}
    </p>
  ) : null;
  if (openId) {
    return (
      <div>
        <OpenPaper
          key={openId}
          submitId={submitId}
          paperId={openId}
          onClose={() => {
            starting.reset();
            onOpen(null);
          }}
          onNewVersion={write}
        />
        {failed}
      </div>
    );
  }
  if (!data || error) {
    return <LoadState isLoading={isLoading} onRetry={() => refetch()} />;
  }
  const { papers, mayManage } = data.data;
  const shown = papers.filter(
    ({ draft, released }) => mayManage || draft || released
  );

  return (
    <Card title={t("Für die Baustelle")} icon={ClipboardList}>
      {shown.length === 0 && (
        <EmptyState title={t("Noch keine Unterlagen")}>
          {t("Sobald das Büro eine Unterlage freigibt, steht sie hier.")}
        </EmptyState>
      )}
      <ul className="divide-y divide-gray-100">
        {shown.map(({ kind, draft, released }) => (
          <li
            key={kind}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
          >
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-medium text-gray-900">
                {t(PAPER_KINDS[kind].label)}
              </p>
              <p className="text-sm text-gray-600">
                {t(PAPER_KINDS[kind].description)}
              </p>
              <div className="mt-1 flex flex-wrap gap-2 empty:hidden">
                {released && (
                  <StatusBadge tone="success">
                    {t(
                      `Freigegeben${released.at ? ` am ${formatDay(todayInVienna(new Date(released.at)))}` : ""}`
                    )}
                  </StatusBadge>
                )}
                {draft && (
                  <StatusBadge tone="warning">
                    {t(
                      released ? `Entwurf, Fassung ${draft.version}` : "Entwurf"
                    )}
                    {draft.openQuestions > 0 &&
                      t(` · ${draft.openQuestions} zu klären`)}
                  </StatusBadge>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {released && (
                <button
                  type="button"
                  onClick={() => onOpen(released._id)}
                  className={buttonClasses("secondary")}
                >
                  {t("Ansehen")}
                </button>
              )}
              {draft ? (
                <button
                  type="button"
                  onClick={() => onOpen(draft._id)}
                  className={buttonClasses("secondary")}
                >
                  {t(mayManage ? "Weiter schreiben" : "Entwurf ansehen")}
                </button>
              ) : (
                !released && (
                  <button
                    type="button"
                    disabled={starting.isLoading}
                    onClick={() => write(kind)}
                    className={buttonClasses("secondary")}
                  >
                    {t("Anlegen")}
                  </button>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
      {failed}
    </Card>
  );
};

export default PapersCard;

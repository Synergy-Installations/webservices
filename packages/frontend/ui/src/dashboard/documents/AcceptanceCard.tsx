"use client";

import {
  type SignaturesView,
  useDeleteAcceptanceMutation,
  useGetSignaturesQuery,
} from "@com.synergy/frontend-backend-dashboard/api/signatures";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { PenLine, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  ActionButton,
  Hint,
  MoreMenu,
  ProblemText,
  Question,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { AcceptanceForm } from "./AcceptanceForm";
import { LoadState } from "./LoadState";
import { SignedList } from "./SignedList";
import { SignPanel } from "./SignPanel";
import { useT } from "../shared/language/useT";

type Mode =
  | { kind: "edit"; id?: string }
  | { kind: "sign"; id: string }
  | { kind: "delete"; id: string };

/** „Unterschrieben. 2 Mängel stehen jetzt bei den Aufgaben.“ */
export const signedText = ({ tasks = 0 }: SignaturesView): string =>
  [
    "Unterschrieben. Das PDF geht an beide.",
    tasks === 1
      ? "1 Mangel steht jetzt bei den Aufgaben."
      : tasks > 1
        ? `${tasks} Mängel stehen jetzt bei den Aufgaben.`
        : "",
  ]
    .filter(Boolean)
    .join(" ");

/**
 * Tab „Unterlagen“ for the office and the Monteure: write the
 * Abnahmeprotokoll, have it signed, find it again.
 */
export const AcceptanceCard = ({
  submitId,
  isOpen,
  onOpen,
}: {
  submitId: string;
  /** Then nothing else of the tab is shown. */
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
}) => {
  const t = useT();
  const { data, isLoading, error, refetch } = useGetSignaturesQuery(submitId, {
    refetchOnMountOrArgChange: true,
  });
  const [remove, removing] = useDeleteAcceptanceMutation();
  const [mode, setMode] = useState<Mode | null>(null);
  const [result, setResult] = useState<SignaturesView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (!data || error) {
    return <LoadState isLoading={isLoading} onRetry={() => refetch()} />;
  }
  const { mayWrite, signed, drafts, start, defectDays = 14 } = data.data;
  const go = (next: Mode | null) => {
    setProblem(null);
    if (next) setResult(null);
    setMode(next);
    onOpen(next?.kind === "edit" || next?.kind === "sign");
  };

  if (isOpen && mode?.kind === "sign") {
    return (
      <Card title={t("Unterschreiben")} icon={PenLine}>
        <SignPanel
          submitId={submitId}
          kind="acceptance"
          itemId={mode.id}
          onClose={() => go({ kind: "edit", id: mode.id })}
          onDone={(answer) => {
            go(null);
            setResult(answer);
          }}
        />
      </Card>
    );
  }
  if (isOpen && mode?.kind === "edit" && start) {
    const draft = drafts.find(({ _id }) => _id === mode.id);
    return (
      <Card title={t("Abnahmeprotokoll")} icon={PenLine}>
        <AcceptanceForm
          key={draft ? `${draft._id}-${draft.revision}` : "new"}
          submitId={submitId}
          draft={draft}
          start={start}
          defectDays={defectDays}
          onSaved={() => go(null)}
          onSign={(id) => go({ kind: "sign", id })}
          onClose={() => go(null)}
        />
      </Card>
    );
  }

  return (
    <Card title={t("Abnahmeprotokoll")} icon={PenLine}>
      <div className="space-y-4">
        {result && (
          <div role="status" className="space-y-2">
            <p className="text-sm font-medium text-green-800">
              {t(signedText(result))}
            </p>
            {!!result.problems?.length && (
              <Hint title={t("Das hat nicht geklappt")}>
                {result.problems.map((text) => (
                  <p key={text}>{t(text)}</p>
                ))}
              </Hint>
            )}
          </div>
        )}
        {!signed.length && !drafts.length && (
          <p className="text-sm text-gray-600">
            {t(
              "Die fertige Arbeit gemeinsam ansehen, Mängel festhalten und beide gleich am Bildschirm unterschreiben lassen."
            )}
          </p>
        )}
        {drafts.length > 0 && (
          <ul className="divide-y divide-gray-100">
            {drafts.map((draft) => (
              <li key={draft._id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-medium text-gray-900">
                      {t(`Abnahmeprotokoll vom ${formatDay(draft.day)}`)}
                    </p>
                    <p className="text-sm text-gray-600">
                      {t("Entwurf, noch nicht unterschrieben")}
                    </p>
                  </div>
                  {mayWrite && (
                    <div className="flex items-center gap-1">
                      <ActionButton
                        icon={Pencil}
                        onClick={() => go({ kind: "edit", id: draft._id })}
                      >
                        {t("Weiter")}
                      </ActionButton>
                      <MoreMenu
                        about="diesem Entwurf"
                        actions={[
                          draft.mayDelete && {
                            label: t("Entwurf löschen"),
                            icon: Trash2,
                            isDanger: true,
                            onClick: () =>
                              go({ kind: "delete", id: draft._id }),
                          },
                        ]}
                      />
                    </div>
                  )}
                </div>
                {mode?.kind === "delete" && mode.id === draft._id && (
                  <div className="mt-2">
                    <Question
                      confirm={t("Ja, löschen")}
                      variant="danger"
                      isBusy={removing.isLoading}
                      onCancel={() => go(null)}
                      onConfirm={async () => {
                        const answer = await remove({
                          submitId,
                          acceptanceId: draft._id,
                        });
                        go(null);
                        if ("error" in answer) {
                          setProblem(problemOf(answer.error).message);
                        }
                      }}
                    >
                      {t("Diesen Entwurf löschen?")}
                    </Question>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {signed.length > 0 && (
          <SignedList submitId={submitId} rows={signed} maySend={mayWrite} />
        )}
        <ProblemText>{t(problem)}</ProblemText>
        {mayWrite && (
          <ActionButton
            icon={Plus}
            variant={drafts.length || signed.length ? "secondary" : "primary"}
            onClick={() => go({ kind: "edit" })}
          >
            {t("Neues Protokoll")}
          </ActionButton>
        )}
      </div>
    </Card>
  );
};

/** For the customer: what they signed. */
export const CustomerSigned = ({
  submitId,
  isAlone,
}: {
  submitId: string;
  /** Nothing else on the page: then it says so if there is none. */
  isAlone: boolean;
}) => {
  const t = useT();
  const { data } = useGetSignaturesQuery(submitId, {
    refetchOnMountOrArgChange: true,
  });
  const signed = data?.data.signed ?? [];
  if (!signed.length) {
    return isAlone && data ? (
      <EmptyState icon={PenLine} title={t("Noch nichts unterschrieben")}>
        {t("Was Sie am Bildschirm unterschreiben, finden Sie danach hier.")}
      </EmptyState>
    ) : null;
  }
  return (
    <Card title={t("Von Ihnen unterschrieben")} icon={PenLine}>
      <SignedList submitId={submitId} rows={signed} />
    </Card>
  );
};

export default AcceptanceCard;

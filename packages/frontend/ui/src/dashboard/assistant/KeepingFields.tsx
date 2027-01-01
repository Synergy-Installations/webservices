"use client";

import { useState } from "react";
import {
  useGetKeepingQuery,
  useGetSubmitKeepingQuery,
  useSaveKeepingMutation,
  useSaveSubmitKeepingMutation,
} from "@com.synergy/frontend-backend-dashboard/api/assistant";
import {
  type AssistantKeeping,
  FREE_KEEP_RULES,
  type FreeKeepRule,
  isKeepRule,
  KEEP_NAMES,
  type KeepingQuestion,
  type KeepRule,
} from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import {
  ActionButton,
  ProblemText,
  Question,
  SelectField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { ModalWindow } from "../shared/page/ModalDialog";

/** How many would go at once, if that is why the server did not save. */
function shorterCount(error: unknown): number | null {
  const data = (error as { data?: Partial<KeepingQuestion> } | undefined)?.data;
  return data?.code === "CONFIRM_SHORTER" && typeof data.count === "number"
    ? data.count
    : null;
}

/** Nothing goes without this question; the server counts again. */
const ShorterQuestion = ({
  count,
  isBusy,
  onYes,
  onNo,
}: {
  count: number;
  isBusy: boolean;
  onYes: () => void;
  onNo: () => void;
}) => {
  const t = useT();
  return (
    <Question
      variant="danger"
      confirm={t("Ja, kürzer behalten")}
      isBusy={isBusy}
      onConfirm={onYes}
      onCancel={onNo}
    >
      {t(
        count === 0
          ? "Die Gespräche werden kürzer behalten als bisher. Jetzt fällt noch keines weg."
          : count === 1
            ? "1 Gespräch ist älter und wird sofort gelöscht. Das lässt sich nicht rückgängig machen."
            : `${count.toLocaleString("de-AT")} Gespräche sind älter und werden sofort gelöscht. Das lässt sich nicht rückgängig machen.`
      )}
    </Question>
  );
};

const namesOf = (rules: readonly KeepRule[]): Record<string, string> =>
  Object.fromEntries(rules.map((rule) => [rule, KEEP_NAMES[rule]]));

/** In the settings: how long the company keeps conversations. */
export const KeepingCard = () => {
  const t = useT();
  const query = useGetKeepingQuery();
  const stored = query.data?.data;
  const [draft, setDraft] = useState<AssistantKeeping | null>(null);
  const [save, { isLoading, isSuccess, error, reset }] =
    useSaveKeepingMutation();
  const value = draft ?? stored;
  const count = shorterCount(error);
  const change = (next: Partial<AssistantKeeping>) => {
    reset();
    if (value) setDraft({ ...value, ...next });
  };
  const isDirty =
    !!draft &&
    !!stored &&
    (draft.projects !== stored.projects || draft.others !== stored.others);
  const send = async (confirmed?: number) => {
    if (!value) return;
    const answer = await save({
      ...value,
      ...(confirmed === undefined ? {} : { confirmed }),
    });
    if (answer.data) setDraft(null);
  };
  return (
    <Card
      title={t("Wie lange Gespräche mit dem Assistenten bleiben")}
      className="mb-6"
    >
      {!value ? (
        <SettingsLoading query={query} />
      ) : (
        <>
          <p className="mb-3 max-w-prose text-sm text-gray-600">
            {t(
              "Gezählt wird ab der letzten Nachricht. Wird ein Projekt gelöscht, gehen seine Gespräche immer mit. Für ein einzelnes Projekt können Sie es dort unter „Mehr“ anders einstellen."
            )}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label={t("Gespräche zu einem Projekt")}
              options={t.all(KEEP_NAMES)}
              value={value.projects}
              onChange={(projects) =>
                isKeepRule(projects) && change({ projects })
              }
            />
            <SelectField
              label={t("Alle anderen Gespräche")}
              options={t.all(namesOf(FREE_KEEP_RULES))}
              value={value.others}
              onChange={(others) => change({ others: others as FreeKeepRule })}
            />
          </div>
          {count !== null && isDirty ? (
            <div className="mt-4">
              <ShorterQuestion
                key={count}
                count={count}
                isBusy={isLoading}
                onYes={() => void send(count)}
                onNo={() => {
                  reset();
                  setDraft(null);
                }}
              />
            </div>
          ) : (
            <SaveRow
              isDirty={isDirty}
              isSaving={isLoading}
              isSaved={isSuccess}
              problem={
                error && count === null ? t(problemOf(error).message) : null
              }
              onSave={() => void send()}
              onDiscard={() => {
                reset();
                setDraft(null);
              }}
            />
          )}
        </>
      )}
    </Card>
  );
};

/** „Gespräche behalten“ in the menu of an Anfrage. */
export const SubmitKeepingWindow = ({
  submitId,
  onClose,
}: {
  submitId: string;
  onClose: () => void;
}) => {
  const t = useT();
  const query = useGetSubmitKeepingQuery(submitId, {
    refetchOnMountOrArgChange: true,
  });
  const stored = query.currentData?.data;
  const [draft, setDraft] = useState<string | null>(null);
  const [save, { isLoading, error, reset }] = useSaveSubmitKeepingMutation();
  const value = draft ?? stored?.own ?? "";
  const count = shorterCount(error);
  const send = async (confirmed?: number) => {
    const answer = await save({
      submitId,
      own: isKeepRule(value) ? value : null,
      ...(confirmed === undefined ? {} : { confirmed }),
    });
    if (answer.data) onClose();
  };
  return (
    <ModalWindow title={t("Gespräche behalten")} onClose={onClose}>
      {!stored ? (
        <SettingsLoading query={query} />
      ) : (
        <>
          <SelectField
            label={t("Gespräche mit dem Assistenten zu diesem Projekt")}
            empty={t(`Wie in der Firma (${KEEP_NAMES[stored.company]})`)}
            options={t.all(KEEP_NAMES)}
            value={value}
            onChange={(next) => {
              reset();
              setDraft(next);
            }}
          />
          <p className="mt-2 text-sm text-gray-600">
            {t(
              "Gilt für die Gespräche aller, die zu diesem Projekt etwas gefragt haben. Gezählt wird ab der letzten Nachricht."
            )}
          </p>
          <div className="mt-4">
            {count !== null ? (
              <ShorterQuestion
                key={count}
                count={count}
                isBusy={isLoading}
                onYes={() => void send(count)}
                onNo={() => {
                  reset();
                  setDraft(null);
                }}
              />
            ) : (
              <>
                <ProblemText className="mb-3">
                  {!!error && t(problemOf(error).message)}
                </ProblemText>
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    variant="primary"
                    isBusy={isLoading}
                    disabled={value === (stored.own ?? "")}
                    onClick={() => void send()}
                  >
                    {t("Speichern")}
                  </ActionButton>
                  <ActionButton disabled={isLoading} onClick={onClose}>
                    {t("Abbrechen")}
                  </ActionButton>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </ModalWindow>
  );
};

"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import {
  useDeleteNewsMutation,
  useGetAllNewsQuery,
  useSaveNewsMutation,
} from "@com.synergy/frontend-backend-dashboard/api/help";
import {
  NEWS_LIMITS,
  type NewsInput,
  type NewsView,
} from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { LegalTextBody } from "../../companies/LegalTextBody";
import {
  ActionButton,
  CheckField,
  ProblemText,
  Question,
  TextField,
} from "../../offers/fields";
import {
  settingsProblem,
  type SettingsProblem,
} from "../../settings/settingsProblem";
import { SettingsLoading } from "../../settings/SettingsLoading";
import { Card } from "../../shared/page/Card";
import { EmptyState } from "../../shared/page/EmptyState";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { useT } from "../../shared/language/useT";

const FAILED =
  "Nicht gespeichert. Ihr Text steht noch da, bitte gleich noch einmal versuchen.";

/** „Betreiber“ → „Neuigkeiten“: what stands under „Was ist neu“. */
export const NewsEditor = () => {
  const t = useT();
  const query = useGetAllNewsQuery();
  /** The entry that is open; "new" for one that does not exist yet. */
  const [open, setOpen] = useState<string | null>(null);
  const news = query.data?.data;
  if (!news) return <SettingsLoading query={query} />;
  const close = () => setOpen(null);
  return (
    <div className="flex flex-col gap-4">
      {open === "new" ? (
        <Card title={t("Neue Neuigkeit")}>
          <NewsForm item={null} onClose={close} />
        </Card>
      ) : (
        <div>
          <ActionButton
            variant="primary"
            icon={Plus}
            onClick={() => setOpen("new")}
          >
            {t("Neuigkeit schreiben")}
          </ActionButton>
        </div>
      )}
      {!news.length && open !== "new" && (
        <EmptyState title={t("Noch keine Neuigkeiten.")}>
          {t("Schreiben Sie kurz, was neu ist und wo man es findet.")}
        </EmptyState>
      )}
      {news.map((item) => (
        <Card
          key={item.id}
          title={item.title}
          action={
            open !== item.id && (
              <ActionButton variant="quiet" onClick={() => setOpen(item.id)}>
                {t("Ändern")}
                <span className="sr-only">: {item.title}</span>
              </ActionButton>
            )
          }
        >
          {open === item.id ? (
            <NewsForm item={item} onClose={close} />
          ) : (
            <Shown item={item} />
          )}
        </Card>
      ))}
    </div>
  );
};

const Shown = ({ item }: { item: NewsView }) => {
  const t = useT();
  return (
    <>
      <p className="mb-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
        {formatDay(item.day)}
        <StatusBadge
          tone={
            !item.isPublished
              ? "neutral"
              : item.day > todayInVienna()
                ? "info"
                : "success"
          }
        >
          {t(
            !item.isPublished
              ? "Entwurf"
              : item.day > todayInVienna()
                ? "Erscheint an diesem Tag"
                : "Zu sehen"
          )}
        </StatusBadge>
      </p>
      <div className="max-w-prose">
        <LegalTextBody text={{ text: item.text, services: [] }} />
      </div>
    </>
  );
};

const NewsForm = ({
  item,
  onClose,
}: {
  item: NewsView | null;
  onClose: () => void;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveNewsMutation();
  const [remove, { isLoading: isRemoving }] = useDeleteNewsMutation();
  const [input, setInput] = useState<NewsInput>({
    title: item?.title ?? "",
    text: item?.text ?? "",
    day: item?.day ?? todayInVienna(),
    isPublished: item?.isPublished ?? false,
  });
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const set = (change: Partial<NewsInput>) =>
    setInput((before) => ({ ...before, ...change }));

  const finish = (result: { error?: unknown }) => {
    if (result.error) {
      setIsAsking(false);
      setProblem(settingsProblem(result.error, FAILED));
    } else onClose();
  };

  return (
    <div className="flex flex-col gap-3">
      <TextField
        label={t("Überschrift")}
        maxLength={NEWS_LIMITS.title}
        value={input.title}
        error={problem?.fields.title}
        onChange={(title) => set({ title })}
      />
      <TextField
        label={t("Was ist neu?")}
        help={t(
          "Kurz, und wo man es findet. „- “ am Anfang einer Zeile macht eine Liste."
        )}
        rows={5}
        maxLength={NEWS_LIMITS.text}
        value={input.text}
        error={problem?.fields.text}
        onChange={(text) => set({ text })}
      />
      <TextField
        label={t("Ab wann zu sehen")}
        type="date"
        value={input.day}
        error={problem?.fields.day}
        onChange={(day) => set({ day })}
      />
      <CheckField
        label={t("Veröffentlichen")}
        help={t(
          "Alle, die im Dashboard arbeiten, sehen es dann, auch in den anderen Firmen. Ohne Haken bleibt es ein Entwurf."
        )}
        checked={input.isPublished}
        onChange={(isPublished) => set({ isPublished })}
      />
      <ProblemText>{t(problem?.message)}</ProblemText>
      {isAsking && item ? (
        <Question
          variant="danger"
          confirm={t("Ja, löschen")}
          isBusy={isRemoving}
          onConfirm={async () => finish(await remove(item.id))}
          onCancel={() => setIsAsking(false)}
        >
          {t(`„${item.title}“ löschen? Sie verschwindet bei allen.`)}
        </Question>
      ) : (
        <div className="flex flex-wrap gap-2">
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            onClick={async () =>
              finish(await save({ id: item?.id ?? null, input }))
            }
          >
            {t("Speichern")}
          </ActionButton>
          <ActionButton disabled={isLoading} onClick={onClose}>
            {t("Abbrechen")}
          </ActionButton>
          {item && (
            <ActionButton
              variant="danger"
              disabled={isLoading}
              onClick={() => setIsAsking(true)}
            >
              {t("Löschen")}
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );
};

export default NewsEditor;

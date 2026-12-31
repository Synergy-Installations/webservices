"use client";

import { type MutableRefObject, useEffect, useRef, useState } from "react";
import type { SaveStep, useStepEditing } from "../../steps/useStepEditing";
import { EditActions } from "../../shared/page/EditActions";
import { inputClasses } from "../../shared/page/classes";
import SumbitMembersRights from "./SumbitMembersRights";
import { useT } from "../../shared/language/useT";

interface Content {
  title?: string;
  description?: string;
}

export interface ContentSettingsProps {
  /** With `chatId` or `vaultId`. */
  params: { id: string; chatId?: string; vaultId?: string };
  /** „Name der Unterhaltung“ */
  nameLabel: string;
  content: Content | undefined;
  isLoading: boolean;
  /** Saves the given fields (RTK Query mutation). */
  update: (changes: any) => any;
  editing: ReturnType<typeof useStepEditing>;
}

/**
 * Name and description while they are edited. Starts from what is stored each
 * time it opens, so „Abbrechen“ leaves nothing behind.
 */
const TitleForm = ({
  nameLabel,
  content,
  save,
  saveRef,
}: {
  nameLabel: string;
  content: Content | undefined;
  save: (changes: Content) => Promise<{ error?: unknown }>;
  saveRef: MutableRefObject<SaveStep | null>;
}) => {
  const t = useT();
  const [before] = useState({
    title: content?.title ?? "",
    description: content?.description ?? "",
  });
  const [form, setForm] = useState(before);

  useEffect(() => {
    saveRef.current = async () => {
      if (
        form.title === before.title &&
        form.description === before.description
      ) {
        return true;
      }
      return !(await save(form)).error;
    };
    return () => {
      saveRef.current = null;
    };
  });

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium text-gray-900">
        {nameLabel}
        <input
          type="text"
          className={`${inputClasses} mt-1 font-normal`}
          value={form.title}
          onChange={(event) => setForm({ ...form, title: event.target.value })}
        />
      </label>
      <label className="block text-sm font-medium text-gray-900">
        {t("Beschreibung (freiwillig)")}
        <textarea
          rows={3}
          className={`${inputClasses} mt-1 font-normal`}
          value={form.description}
          onChange={(event) =>
            setForm({ ...form, description: event.target.value })
          }
        />
      </label>
    </div>
  );
};

/** Settings of a conversation or a folder: name, description, who sees it. */
export const ContentSettings = ({
  params,
  nameLabel,
  content,
  isLoading,
  update,
  editing: { bar, saveRef },
}: ContentSettingsProps) => {
  const t = useT();
  const saveTitle = useRef<SaveStep | null>(null);
  const saveRights = useRef<SaveStep | null>(null);

  useEffect(() => {
    saveRef.current = async () => {
      for (const save of [saveTitle, saveRights]) {
        if (save.current && !(await save.current())) return false;
      }
      return true;
    };
    return () => {
      saveRef.current = null;
    };
  }, [saveRef]);

  return (
    <div className="max-w-3xl">
      {isLoading ? (
        <div role="status" className="animate-pulse space-y-3">
          <span className="sr-only">{t("Wird geladen…")}</span>
          <div className="h-6 w-48 rounded-lg bg-gray-200" />
          <div className="h-20 rounded-xl bg-gray-200" />
        </div>
      ) : bar.isEditing ? (
        <TitleForm
          nameLabel={nameLabel}
          content={content}
          saveRef={saveTitle}
          save={(changes) =>
            update({
              _id: params.chatId ?? params.vaultId,
              submitId: params.id,
              ...changes,
            })
          }
        />
      ) : (
        content?.description && (
          <p className="text-gray-700">{content.description}</p>
        )
      )}
      <SumbitMembersRights
        params={params}
        submit={content}
        updateSubmit={update}
        isGetSubmitLoading={isLoading}
        editSubmitToggle={bar.isEditing}
        saveRef={saveRights}
        actions={<EditActions {...bar} />}
        styles={{ containerClassName: "w-full mt-6" }}
      />
    </div>
  );
};

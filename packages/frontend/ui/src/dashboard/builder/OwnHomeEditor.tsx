"use client";

import { useState } from "react";
import { useSaveOwnHomeMutation } from "@com.synergy/frontend-backend-dashboard/api/builder";
import {
  emptyList,
  isSameList,
  type ListSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { SaveRow } from "../settings/SaveRow";
import { settingsProblem } from "../settings/settingsProblem";
import { buttonClasses } from "../shared/page/classes";
import { useViewer } from "../shared/viewer";
import { ArrangeList } from "./ArrangeList";
import { visibleTiles } from "./homeTiles";
import { HomePreview } from "./HomePreview";
import { useArrangement } from "./useArrangement";
import { WithPreview } from "./WithPreview";
import { useT } from "../shared/language/useT";

/** „Startseite“ of a person: only for themselves. */
export const OwnHomeEditor = () => {
  const t = useT();
  const { home, ownHome } = useArrangement();
  const { viewer } = useViewer();
  const { isOn } = useFeatures();
  const [save, { isLoading }] = useSaveOwnHomeMutation();
  const [draft, setDraft] = useState<ListSetup | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const stored = ownHome ?? emptyList();
  const setup = draft ?? stored;

  const submit = async (next: ListSetup) => {
    setProblem(null);
    const result = await save(next);
    if ("error" in result) {
      setProblem(settingsProblem(result.error).message);
      return;
    }
    setDraft(null);
    setIsSaved(true);
  };

  return (
    <>
      <WithPreview
        preview={
          <HomePreview tiles={visibleTiles(viewer, isOn, home, setup)} />
        }
      >
        <ArrangeList
          title={t("Startseite")}
          list="home"
          entries={visibleTiles(viewer, isOn, home, null)}
          setup={setup}
          canRename={false}
          onChange={(next) => {
            setDraft(next);
            setIsSaved(false);
          }}
        />
      </WithPreview>
      <SaveRow
        isDirty={!isSameList(setup, stored)}
        isSaving={isLoading}
        isSaved={isSaved}
        problem={t(problem)}
        onSave={() => submit(setup)}
        onDiscard={() => {
          setDraft(null);
          setProblem(null);
        }}
      >
        {!isSameList(setup, emptyList()) && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => submit(emptyList())}
            className={buttonClasses("quiet")}
          >
            {t("Auf Standard zurücksetzen")}
          </button>
        )}
      </SaveRow>
    </>
  );
};

export default OwnHomeEditor;

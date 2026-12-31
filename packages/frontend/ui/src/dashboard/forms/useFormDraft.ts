import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type OpenedForm,
  type PublishRefusal,
  usePublishQuestionnaireMutation,
  useSaveQuestionnaireMutation,
} from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import type { QuestionnaireDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import type { FormDetails } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import type { FormProblem } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import {
  type SettingsProblem,
  settingsProblem,
} from "../settings/settingsProblem";
import { createAutosave, type SaveState } from "./autosave";
import { useT } from "../shared/language/useT";

const NOT_PUBLISHED =
  "Der Fragebogen konnte nicht online gehen. Bitte gleich noch einmal versuchen.";

const isChanged = (error: unknown): boolean =>
  (error as { data?: { code?: unknown } } | null)?.data?.code === "CHANGED";

export type FormDetailsPatch = Partial<
  Pick<FormDetails, "name" | "slug" | "websites">
>;

/** The questionnaire while it is being changed; it saves itself. */
export function useFormDraft({ form }: Pick<OpenedForm, "form">) {
  const t = useT();
  const [draft, setDraft] = useState(form.draft);
  const [state, setState] = useState<SaveState>({ at: "saved" });
  const [saveForm] = useSaveQuestionnaireMutation();
  const [publishForm, publishing] = usePublishQuestionnaireMutation();

  // Each save names the version it started from, so they go one by one.
  const version = useRef(form.draftVersion);
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback(<T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.current.then(work, work);
    turn.current = next;
    return next;
  }, []);

  const autosave = useMemo(
    () =>
      createAutosave<QuestionnaireDefinition>(
        (value) =>
          inTurn(async () => {
            const result = await saveForm({
              id: form.id,
              version: version.current,
              draft: value,
            });
            if ("error" in result) {
              const { message } = settingsProblem(result.error);
              return { message, isOver: isChanged(result.error) };
            }
            version.current = result.data.data.draftVersion;
            return null;
          }),
        setState
      ),
    [form.id, inTurn, saveForm]
  );

  // Leaving the page inside the dashboard saves; closing it asks first.
  useEffect(
    () => () => {
      autosave.flush();
    },
    [autosave]
  );
  const isOpen = state.at !== "saved";
  useEffect(() => {
    if (!isOpen) return undefined;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isOpen]);

  const change = useCallback(
    (next: QuestionnaireDefinition) => {
      setDraft(next);
      autosave.change(next);
    },
    [autosave]
  );

  /** Name, address and websites count at once. Null: it worked. */
  const saveDetails = (
    patch: FormDetailsPatch
  ): Promise<SettingsProblem | null> =>
    inTurn(async () => {
      const result = await saveForm({
        id: form.id,
        version: version.current,
        ...patch,
      });
      if ("error" in result) return settingsProblem(result.error);
      version.current = result.data.data.draftVersion;
      return null;
    });

  /** Null: online. */
  const publish = async (): Promise<{
    message: string;
    problems: FormProblem[];
  } | null> => {
    if (!(await autosave.flush())) {
      return {
        message: t(
          "Ihre letzten Änderungen sind noch nicht gespeichert. Danach kann der Fragebogen online gehen."
        ),
        problems: [],
      };
    }
    return inTurn(async () => {
      const result = await publishForm({
        id: form.id,
        version: version.current,
      });
      if ("error" in result) {
        const refusal = (result.error as { data?: PublishRefusal } | undefined)
          ?.data;
        return {
          message: settingsProblem(result.error, NOT_PUBLISHED).message,
          problems: refusal?.problems ?? [],
        };
      }
      version.current = result.data.data.draftVersion;
      return null;
    });
  };

  return {
    draft,
    change,
    state,
    /** Tries again after a failure. */
    save: autosave.flush,
    saveDetails,
    publish,
    isPublishing: publishing.isLoading,
  };
}

export type FormDraft = ReturnType<typeof useFormDraft>;

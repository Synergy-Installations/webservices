import { useState } from "react";
import {
  useGetSetupQuery,
  useSaveSetupMutation,
} from "@com.synergy/frontend-backend-dashboard/api/builder";
import {
  SETUP_PARTS,
  type SetupPart,
  type SetupValues,
  type StoredSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/setupParts";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
  stillWrong,
} from "../settings/settingsProblem";

/**
 * A part of the setup while it is being changed: loads it, keeps what is
 * typed, checks and saves it. Nothing typed is lost if saving fails.
 */
export function useSetupDraft<P extends SetupPart>(part: P) {
  const query = useGetSetupQuery(part);
  const [save, { isLoading: isSaving }] = useSaveSetupMutation();
  const stored = query.data?.data as StoredSetup<P> | undefined;
  const [draft, setDraft] = useState<{
    value: SetupValues[P];
    /** The version it started from: a later one must not be overwritten. */
    version: number;
  } | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  /** It was found here, so it can be looked at again here. */
  const [isOwnCheck, setIsOwnCheck] = useState(false);

  const value = draft?.value ?? stored?.value;
  const change = (next: SetupValues[P]) => {
    setDraft((current) => ({
      value: next,
      version: current?.version ?? stored?.version ?? 0,
    }));
    setIsSaved(false);
    if (!problem || !isOwnCheck) return;
    const parsed = SETUP_PARTS[part].parse(next);
    setProblem(stillWrong(problem, "errors" in parsed ? parsed.errors : {}));
  };
  /** Saves what is there, or `next` instead of it. True if it worked. */
  const submit = async (next: SetupValues[P] | undefined = value) => {
    if (next === undefined) return false;
    // The same check as on the server, for an answer without waiting.
    const parsed = SETUP_PARTS[part].parse(next);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      setIsOwnCheck(true);
      return false;
    }
    setProblem(null);
    const result = await save({
      part,
      value: parsed.value,
      version: draft?.version ?? stored?.version ?? 0,
    });
    if ("error" in result) {
      setProblem(settingsProblem(result.error));
      setIsOwnCheck(false);
      return false;
    }
    setDraft(null);
    setIsSaved(true);
    return true;
  };

  return {
    query,
    /** Undefined while it is loading. */
    value,
    stored: stored?.value,
    change,
    submit,
    errors: problem?.fields ?? {},
    /** For `SaveRow`. */
    row: {
      isDirty:
        !!draft &&
        JSON.stringify(draft.value) !== JSON.stringify(stored?.value),
      isSaving,
      isSaved,
      problem: problem?.message ?? null,
      onSave: () => void submit(),
      onDiscard: () => {
        setDraft(null);
        setProblem(null);
      },
    },
  };
}

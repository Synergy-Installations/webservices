import { useRef, useState } from "react";

/** Saves what is on screen; false if that failed. */
export type SaveStep = () => Promise<boolean>;

/**
 * „Bearbeiten“, „Speichern“ and „Abbrechen“ of a step page. The page puts its
 * save into `saveRef`. It stays open for editing until the server has
 * answered, and also if saving failed, so nothing typed is lost.
 */
export function useStepEditing() {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const saveRef = useRef<SaveStep | null>(null);

  return {
    saveRef,
    bar: {
      isEditing,
      isSaving,
      hasFailed,
      setIsEditing: (next: boolean) => {
        setHasFailed(false);
        setIsEditing(next);
      },
      onSave: async () => {
        if (isSaving || !saveRef.current) return;
        setIsSaving(true);
        setHasFailed(false);
        const isSaved = await saveRef.current().catch(() => false);
        setIsSaving(false);
        setHasFailed(!isSaved);
        if (isSaved) setIsEditing(false);
      },
    },
  };
}

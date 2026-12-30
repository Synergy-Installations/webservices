import { useUser } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import { releasePreviews, storedFileOf } from "../shared/file-upload/uploads";
import { useUploadFiles } from "../shared/file-upload/useUploadFiles";
import {
  draftKey,
  type MessageAttempt,
  parseDraft,
  storedDraft,
} from "./messageField";

/** Storage can be unavailable (private mode); then there is no draft. */
const storage = {
  read: (key: string) => {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write: (key: string, value: string | null) => {
    try {
      if (value === null) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, value);
    } catch {
      // Then the text lives only as long as the page.
    }
  },
};

/**
 * Text and files of a message until it is sent. Kept per conversation in the
 * browser tab, so they are still there after opening another page.
 */
export function useMessageDraft(placeId: string) {
  const { user } = useUser();
  const key = user ? draftKey(user.id, placeId) : null;
  const [text, setText] = useState("");
  const [files, setFiles] = useUploadFiles();
  const [attempt, setAttempt] = useState<MessageAttempt | null>(null);
  const loadedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!key) return;
    if (loadedKey.current !== key) {
      loadedKey.current = key;
      const draft = parseDraft(storage.read(key));
      if (draft) {
        // What was typed while the page was loading wins.
        setText((typed) => typed || draft.text);
        setFiles((added) => (added.length ? added : draft.files));
        setAttempt(draft.attempt ?? null);
        return;
      }
    }
    const uploaded = files
      .filter((file) => file.status === "uploaded")
      .map(storedFileOf);
    storage.write(key, storedDraft({ text, files: uploaded, attempt }));
  }, [key, text, files, attempt, setFiles]);

  /** Sent: nothing is left to keep, even if the page was left meanwhile. */
  const clear = () => {
    if (key) storage.write(key, null);
    releasePreviews(files);
    setText("");
    setFiles([]);
    setAttempt(null);
  };

  return { text, setText, files, setFiles, attempt, setAttempt, clear };
}

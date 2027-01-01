import { useEffect, useRef, useState } from "react";
import {
  type RequestPlace,
  useAddRequestFileMutation,
  useCheckRequestPhotoMutation,
} from "@com.synergy/frontend-backend-dashboard/api/requests";
import type { AskedRequest } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import {
  putFileWithProgress,
  requestUploadGrant,
} from "../../shared/upload/tokenUpload";
import { VisitorError } from "../../shared/utils/serverMessage";
import { shrinkPhoto } from "../orders/photoUpload";
import { lookAtPhoto } from "./photoLook";

/** A file on its way. Once it is stored, the request itself holds it. */
export interface Sending {
  key: number;
  name: string;
  file: File;
  percent: number;
  /** What to say if it did not arrive; it stays here for another try. */
  problem: string | null;
  /** It is stored; the list just does not have it yet. */
  filePath?: string;
}

/**
 * What is still on its way. A file that is stored stays until the list has it:
 * on a slow phone it would be gone for some seconds and look lost.
 */
export const stillOnTheWay = (
  sending: Sending[],
  stored: readonly { filePath: string }[]
): Sending[] => {
  const left = sending.filter(
    (entry) => !stored.some(({ filePath }) => filePath === entry.filePath)
  );
  return left.length === sending.length ? sending : left;
};

const FAILED = "Nicht angekommen. Bitte noch einmal versuchen.";

/**
 * Sends files for a request, one after the other. Each one is kept on the
 * server as soon as it is there: a closed page loses nothing.
 */
export function useRequestFiles({
  submitId,
  request,
  hasPhotoCheck,
}: {
  submitId: string;
  request: AskedRequest;
  hasPhotoCheck: boolean;
}) {
  const place: RequestPlace = { submitId, requestId: request._id };
  const [add] = useAddRequestFileMutation();
  const [check] = useCheckRequestPhotoMutation();
  const [sending, setSending] = useState<Sending[]>([]);
  const [hints, setHints] = useState<Record<string, string>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(0);
  const count = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const isHere = useRef(true);
  const urls = useRef<string[]>([]);
  useEffect(() => {
    isHere.current = true;
    const made = urls.current;
    return () => {
      isHere.current = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // For good: a file that is taken away again must not come back from here.
  const { drafts } = request;
  useEffect(
    () => setSending((before) => stillOnTheWay(before, drafts)),
    [drafts, sending]
  );

  const change = (key: number, next: Partial<Sending>) =>
    setSending((before) =>
      before.map((entry) => (entry.key === key ? { ...entry, ...next } : entry))
    );

  const send = async ({ key, file: chosen }: Sending) => {
    try {
      const isPhoto = request.kind === "photo";
      const file = isPhoto ? await shrinkPhoto(chosen) : chosen;
      const grant = await requestUploadGrant(
        `/api/dashboard/submits/${submitId}/upload-token`,
        {
          filename: file.name,
          contentType: file.type,
          size: file.size,
          purpose: "request",
          requestId: request._id,
        }
      );
      await putFileWithProgress(grant, file, (percent) =>
        change(key, { percent })
      );
      const filePath = `/${grant.path}`;
      await add({
        ...place,
        file: {
          name: file.name,
          filePath,
          size: file.size,
          type: grant.contentType,
        },
      }).unwrap();
      if (!isHere.current) return;
      if (isPhoto) {
        const url = URL.createObjectURL(file);
        urls.current.push(url);
        setPreviews((before) => ({ ...before, [filePath]: url }));
      }
      change(key, { percent: 100, filePath });
      if (!isPhoto) return;
      const { problem, copy } = await lookAtPhoto(file, hasPhotoCheck);
      if (problem) setHints((before) => ({ ...before, [filePath]: problem }));
      if (!copy) return;
      // Nobody waits for it: the photo can be handed over meanwhile.
      setChecking((running) => running + 1);
      void check({ ...place, filePath, picture: copy }).finally(() =>
        setChecking((running) => running - 1)
      );
    } catch (error) {
      const said = (error as { data?: { error?: unknown } } | null)?.data
        ?.error;
      change(key, {
        percent: 0,
        problem:
          error instanceof VisitorError
            ? error.message
            : typeof said === "string" && said.includes(" ")
              ? said
              : FAILED,
      });
    }
  };

  const start = (entry: Sending) => {
    queue.current = queue.current.then(() => send(entry));
  };

  const onTheWay = stillOnTheWay(sending, drafts);
  return {
    sending: onTheWay,
    /** What the program itself noticed, by file. */
    hints,
    /** Shown from here, without loading them again. */
    previews,
    isSending: onTheWay.some(({ problem, filePath }) => !problem && !filePath),
    isChecking: checking > 0,
    addFiles: (files: readonly File[]) => {
      const added = files.map((file) => ({
        key: count.current++,
        name: file.name,
        file,
        percent: 0,
        problem: null,
      }));
      setSending((before) => [...before, ...added]);
      added.forEach(start);
    },
    retry: (entry: Sending) => {
      change(entry.key, { problem: null, percent: 0 });
      start(entry);
    },
    giveUp: (key: number) =>
      setSending((before) => before.filter((entry) => entry.key !== key)),
  };
}

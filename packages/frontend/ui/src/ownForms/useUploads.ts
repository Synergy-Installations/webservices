"use client";

import { useCallback, useRef, useState } from "react";
import type { FormQuestion } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  type FormFile,
  fileProblem,
} from "@com.synergy/frontend-backend-dashboard/forms/files";
import type { FormWords } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import type { FileState } from "./fields";

const NOTHING: FileState = { loading: [], problem: "" };

/**
 * Files on their way. They belong to the whole questionnaire, not to the
 * page: whoever goes on in the meantime does not lose them.
 */
export function useUploads({
  words,
  maxFileMb,
  upload,
  onUploaded,
}: {
  words: FormWords;
  maxFileMb: number;
  /** Null: nothing is sent, the file only gets its line. */
  upload: ((question: string, file: File) => Promise<FormFile>) | null;
  onUploaded: (question: string, file: FormFile) => void;
}) {
  const [states, setStates] = useState<Record<string, FileState>>({});
  const trials = useRef(0);

  const change = useCallback(
    (question: string, next: (state: FileState) => FileState) =>
      setStates((before) => ({
        ...before,
        [question]: next(before[question] ?? NOTHING),
      })),
    []
  );

  const addFiles = (
    question: FormQuestion,
    files: File[],
    alreadyThere: number
  ) => {
    const { key } = question;
    const free =
      question.maxFiles -
      alreadyThere -
      (states[key]?.loading.length ?? 0);
    const problems = files.flatMap((file) => {
      const problem = fileProblem(file, question.fileKinds, maxFileMb);
      return problem
        ? [words(problem, { name: file.name, limit: maxFileMb })]
        : [];
    });
    const fitting = files.filter(
      (file) => !fileProblem(file, question.fileKinds, maxFileMb)
    );
    if (fitting.length > free) {
      problems.push(words("tooManyFiles", { limit: question.maxFiles }));
    }
    const chosen = fitting.slice(0, Math.max(0, free));
    change(key, (state) => ({
      loading: [...state.loading, ...chosen.map(({ name }) => name)],
      problem: problems.join(" "),
    }));
    for (const file of chosen) {
      const arrived = (problem = "") =>
        change(key, (state) => {
          const at = state.loading.indexOf(file.name);
          return {
            loading: state.loading.filter((_, index) => index !== at),
            problem: problem || state.problem,
          };
        });
      if (!upload) {
        trials.current += 1;
        const { name, size, type } = file;
        onUploaded(key, { name, size, type, path: `trial/${trials.current}` });
        arrived();
        continue;
      }
      upload(key, file).then(
        (uploaded) => {
          onUploaded(key, uploaded);
          arrived();
        },
        (error: unknown) =>
          arrived(
            (error instanceof Error && error.message) ||
              words("fileFailed", { name: file.name })
          )
      );
    }
  };

  return {
    addFiles,
    fileState: (question: string): FileState => states[question] ?? NOTHING,
    isUploading: Object.values(states).some(({ loading }) => loading.length),
  };
}

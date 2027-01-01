import { useState } from "react";
import {
  useStartImportMutation,
  useTellImportMutation,
} from "@com.synergy/frontend-backend-dashboard/api/imports";
import { IMPORT_LIMITS } from "@com.synergy/frontend-backend-dashboard/dataImport/limits";
import { putFileWithProgress } from "../../shared/upload/tokenUpload";
import { problemOf } from "../offers/problem";

const FAILED =
  "Das Hochladen hat nicht geklappt. Bitte gleich noch einmal versuchen.";

/**
 * Brings files to a new import. Gives its id; null if it did not work, then
 * `problem` says why.
 */
export function useImportUpload() {
  const [start] = useStartImportMutation();
  const [tell] = useTellImportMutation();
  const [percent, setPercent] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const bring = async (files: readonly File[]): Promise<string | null> => {
    setProblem(null);
    if (!files.length) return null;
    if (files.length > IMPORT_LIMITS.files) {
      setProblem(
        `Es gehen höchstens ${IMPORT_LIMITS.files} Dateien auf einmal.`
      );
      return null;
    }
    setPercent(0);
    try {
      const begun = await start({
        files: files.map(({ name, size, type }) => ({ name, size, type })),
      });
      if ("error" in begun) {
        setProblem(problemOf(begun.error).message);
        return null;
      }
      const { id, uploads } = begun.data!.data;
      const all = files.reduce((sum, { size }) => sum + size, 0) || 1;
      let sent = 0;
      for (const [index, file] of Array.from(files.entries())) {
        await putFileWithProgress(uploads[index], file, (part) =>
          setPercent(
            Math.round(((sent + (file.size * part) / 100) / all) * 100)
          )
        );
        sent += file.size;
      }
      const arrived = await tell({ id, step: { do: "arrived" } });
      if ("error" in arrived) {
        setProblem(problemOf(arrived.error).message);
        return null;
      }
      return id;
    } catch (error) {
      console.error(error);
      setProblem(FAILED);
      return null;
    } finally {
      setPercent(null);
    }
  };
  return { bring, percent, problem };
}

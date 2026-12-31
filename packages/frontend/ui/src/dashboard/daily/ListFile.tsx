"use client";

import {
  decodeFile,
  TABLE_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/material/priceSource";
import { Upload } from "lucide-react";
import { useId, useState } from "react";
import { ProblemText } from "../offers/fields";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const MAX_SPREADSHEET = 10_000_000;

/**
 * The text of a list: CSV as it is, Excel files as CSV. Throws a sentence.
 * What unpacks Excel files is loaded only for them.
 */
export async function readListFile(file: File): Promise<string> {
  const { isSpreadsheet, NOT_READABLE, readSpreadsheet } =
    await import("@com.synergy/frontend-backend-dashboard/platform/spreadsheet");
  if (isSpreadsheet(file.name)) {
    if (file.size > MAX_SPREADSHEET) {
      throw new Error("Die Datei ist zu groß. Bitte in Teilen einlesen.");
    }
    const sheet = readSpreadsheet(new Uint8Array(await file.arrayBuffer()));
    if ("error" in sheet) throw new Error(sheet.error);
    return sheet.text;
  }
  if (/\.(xls|ods|pdf|docx?)$/i.test(file.name)) throw new Error(NOT_READABLE);
  if (file.size > TABLE_LIMITS.content) {
    throw new Error("Die Datei ist zu groß. Bitte in Teilen einlesen.");
  }
  return decodeFile(await file.arrayBuffer());
}

/** „Datei wählen“ for a list; gives its text. */
export const ListFile = ({
  name,
  isMain = false,
  onRead,
}: {
  /** Of the file that is open; "" without one. */
  name: string;
  /** The next thing to do on the page. */
  isMain?: boolean;
  onRead: (content: string, name: string) => void;
}) => {
  const t = useT();
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const open = async (file: File | undefined) => {
    setProblem(null);
    if (!file) return;
    try {
      onRead(await readListFile(file), file.name);
    } catch (error) {
      const { message } = error as Error;
      setProblem(
        // Sentences of ours, not of the browser.
        /^(Die|Diese|In der) /.test(message)
          ? message
          : "Die Datei ließ sich nicht öffnen."
      );
    }
  };
  return (
    <div>
      <input
        id={id}
        type="file"
        accept=".csv,.txt,.tsv,.xlsx,text/csv,text/plain"
        className="peer sr-only"
        onChange={(event) => {
          void open(event.target.files?.[0]);
          // The same file again, after it was corrected.
          event.target.value = "";
        }}
      />
      <label
        htmlFor={id}
        className={buttonClasses(
          isMain ? "primary" : "secondary",
          "cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-700 peer-focus-visible:ring-offset-2"
        )}
      >
        <Upload className="h-4 w-4" aria-hidden="true" />
        {t(name ? "Andere Datei wählen" : "Datei wählen")}
      </label>
      {name && (
        <span className="ml-3 break-all text-sm text-gray-900">{name}</span>
      )}
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
    </div>
  );
};

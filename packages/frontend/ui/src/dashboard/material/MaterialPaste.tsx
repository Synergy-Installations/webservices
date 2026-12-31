"use client";

import type { MaterialInput } from "@com.synergy/frontend-backend-dashboard/api/materialList";
import { UNITS } from "@com.synergy/frontend-backend-dashboard/material/groups";
import { readPastedMaterial } from "@com.synergy/frontend-backend-dashboard/material/pasteMaterial";
import { useMemo, useState } from "react";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { amountText } from "./materialDisplay";

/** Lines from Excel or Google Sheets: paste, look, take over. */
export const MaterialPaste = ({
  isSaving,
  onSave,
  onClose,
}: {
  isSaving: boolean;
  onSave: (lines: MaterialInput[]) => Promise<boolean>;
  onClose: () => void;
}) => {
  const [text, setText] = useState("");
  const { lines, problems } = useMemo(() => readPastedMaterial(text), [text]);

  return (
    <div className="rounded-lg bg-gray-50 p-3 sm:p-4">
      <label className="block text-sm font-medium text-gray-900">
        <span className="mb-1 block">Zeilen aus einer Tabelle einfügen</span>
        <textarea
          autoFocus
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={"Bezeichnung\tMenge\tEinheit"}
          className={`${inputClasses} font-mono text-sm`}
        />
      </label>
      <p className="mt-1 text-sm text-gray-600">
        In Excel oder Google Sheets markieren, kopieren, hier einfügen. Spalten
        wie „Bezeichnung“, „Menge“, „Einheit“, „Händler“ und „Notiz“ werden
        erkannt.
      </p>

      {lines.length > 0 && (
        <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-gray-200 bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">So kommen die Zeilen an</caption>
            <thead className="border-b border-gray-200 text-gray-600">
              <tr>
                <th className="px-3 py-2 font-medium">Was</th>
                <th className="px-3 py-2 text-right font-medium">Menge</th>
                <th className="px-3 py-2 font-medium max-sm:hidden">
                  Händler, Notiz
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {lines.map((line, index) => (
                <tr key={index}>
                  <td className="px-3 py-2 [overflow-wrap:anywhere]">
                    {line.name}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    {amountText(line.quantity)} {UNITS[line.unit]}
                  </td>
                  <td className="break-words px-3 py-2 max-sm:hidden">
                    {[line.dealer, line.note].filter(Boolean).join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {problems.length > 0 && (
        <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="font-medium">
            {problems.length === 1
              ? "1 Zeile kommt nicht mit:"
              : `${problems.length} Zeilen kommen nicht mit:`}
          </p>
          <ul className="mt-1 ml-5 list-disc">
            {problems.slice(0, 10).map((problem, index) => (
              <li key={index} className="break-words">
                {problem.text}: {problem.reason}
              </li>
            ))}
          </ul>
          {problems.length > 10 && <p>und {problems.length - 10} weitere</p>}
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={isSaving || !lines.length}
          onClick={async () => {
            if (await onSave(lines)) onClose();
          }}
          className={buttonClasses("primary")}
        >
          {lines.length === 1
            ? "1 Zeile übernehmen"
            : `${lines.length} Zeilen übernehmen`}
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
};

export default MaterialPaste;

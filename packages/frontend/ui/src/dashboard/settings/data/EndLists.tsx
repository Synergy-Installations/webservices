"use client";

import { useState } from "react";
import {
  type EndRow,
  splitList,
} from "@com.synergy/frontend-backend-dashboard/companies/closing";
import { ActionButton } from "../../offers/fields";
import { useT } from "../../shared/language/useT";

/** So many lines are there at once; the rest after a click. */
const FEW = 6;

/** What goes and what stays when a company is deleted. */
export const EndLists = ({ list }: { list: readonly EndRow[] }) => {
  const t = useT();
  const { goes, stays } = splitList(list);
  const [isWhole, setIsWhole] = useState(false);
  const shown = isWhole ? goes : goes.slice(0, FEW);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div>
        <h4 className="font-medium text-gray-900">{t("Wird gelöscht")}</h4>
        {goes.length ? (
          <ul className="mt-1 divide-y divide-gray-100">
            {shown.map(({ name, goes: count }) => (
              <li key={name} className="flex justify-between gap-4 py-1.5">
                <span className="min-w-0 break-words text-gray-900">
                  {t(name)}
                </span>
                <span className="shrink-0 tabular-nums text-gray-600">
                  {count.toLocaleString("de-AT")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-gray-600">{t("Nichts.")}</p>
        )}
        {goes.length > FEW && (
          <ActionButton variant="quiet" onClick={() => setIsWhole(!isWhole)}>
            {t(isWhole ? "Weniger zeigen" : `Alle ${goes.length} zeigen`)}
          </ActionButton>
        )}
        <p className="mt-1 text-gray-600">
          {t(
            "Dazu alle Fotos und Dateien. Sie verschwinden in den Nächten danach aus dem Speicher."
          )}
        </p>
      </div>
      {stays.length > 0 && (
        <div>
          <h4 className="font-medium text-gray-900">
            {t("Bleibt gespeichert")}
          </h4>
          <ul className="mt-1 divide-y divide-gray-100">
            {stays.map(({ name, stays: count, why }) => (
              <li key={name} className="py-1.5">
                <span className="flex justify-between gap-4">
                  <span className="min-w-0 break-words text-gray-900">
                    {t(name)}
                  </span>
                  <span className="shrink-0 tabular-nums text-gray-600">
                    {count.toLocaleString("de-AT")}
                  </span>
                </span>
                <span className="block text-gray-600">{t(why)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default EndLists;

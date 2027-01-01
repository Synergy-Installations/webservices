"use client";

import { useState } from "react";
import {
  useGetImportUndoQuery,
  useUndoImportMutation,
} from "@com.synergy/frontend-backend-dashboard/api/imports";
import type { ImportRunView } from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import { IMPORT_TARGETS } from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import {
  ActionButton,
  CheckField,
  ProblemText,
  Question,
  QueryState,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { countLines } from "./texts";

/** „Zurücknehmen“: says first what would go, and what stays. */
export const UndoCard = ({ run }: { run: ImportRunView }) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Card title={t("Import zurücknehmen")}>
      {isOpen ? (
        <Undo id={run._id} onClose={() => setIsOpen(false)} />
      ) : (
        <>
          <p className="mb-3 max-w-prose text-sm text-gray-700">
            {t(
              "War es die falsche Liste? Dann verschwindet alles wieder, was dieser Import angelegt hat, und Geändertes ist wie vorher. Was Sie selbst eingetragen haben, bleibt."
            )}
          </p>
          <ActionButton onClick={() => setIsOpen(true)}>
            {t("Import zurücknehmen …")}
          </ActionButton>
        </>
      )}
    </Card>
  );
};

const Undo = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const t = useT();
  const query = useGetImportUndoQuery(id);
  const [undo, { isLoading, error }] = useUndoImportMutation();
  const [withChanged, setWithChanged] = useState(false);
  const data = query.data?.data;
  if (!data) {
    return (
      <QueryState
        query={query}
        failed={t("Das konnte nicht geladen werden.")}
      />
    );
  }
  const lines = countLines(t, data.removes);
  return (
    <Question
      confirm={t("Ja, zurücknehmen")}
      variant="danger"
      isBusy={isLoading}
      onConfirm={() => undo({ id, withChanged })}
      onCancel={onClose}
    >
      <p className="font-semibold">{t("Diesen Import zurücknehmen?")}</p>
      {lines.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {lines.map(({ target, name, text }) => (
            <li key={target}>
              {name}: {text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2">{t("Davon ist nichts mehr da.")}</p>
      )}
      {data.usedCount > 0 && (
        <div className="mt-3">
          <p className="font-medium">
            {t(
              data.usedCount === 1
                ? "1 bleibt, weil damit schon gearbeitet wird:"
                : `${data.usedCount} bleiben, weil damit schon gearbeitet wird:`
            )}
          </p>
          <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto text-gray-700">
            {data.used.map(({ target, name, reason }, index) => (
              <li key={index} className="break-words">
                {name || t(IMPORT_TARGETS[target].name)}: {t(reason)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.changedCount > 0 && (
        <div className="mt-3">
          <p className="font-medium">
            {t(
              data.changedCount === 1
                ? "1 wurde inzwischen von jemandem geändert:"
                : `${data.changedCount} wurden inzwischen von jemandem geändert:`
            )}
          </p>
          <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto text-gray-700">
            {data.changed.map(({ target, name }, index) => (
              <li key={index} className="break-words">
                {t(IMPORT_TARGETS[target].name)}: {name}
              </li>
            ))}
          </ul>
          <CheckField
            label={t("Das Geänderte auch zurücknehmen")}
            checked={withChanged}
            disabled={isLoading}
            onChange={setWithChanged}
          />
        </div>
      )}
      <ProblemText className="mt-2">
        {t(error ? problemOf(error).message : null)}
      </ProblemText>
    </Question>
  );
};

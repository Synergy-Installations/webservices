"use client";

import {
  type MaterialInput,
  useAddMaterialMutation,
  useGetMaterialListQuery,
} from "@com.synergy/frontend-backend-dashboard/api/materialList";
import {
  hereLabel,
  isHere,
} from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import { materialParts } from "@com.synergy/frontend-backend-dashboard/material/serviceMaterial";
import { Boxes, ClipboardPaste, Plus } from "lucide-react";
import { useState } from "react";
import { answerText } from "../orders/answerText";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";
import { MaterialForm } from "./MaterialForm";
import { MaterialPaste } from "./MaterialPaste";
import { MaterialRow } from "./MaterialRow";
import { useT } from "../shared/language/useT";

const Material = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const { data, isLoading, error, refetch } = useGetMaterialListQuery(
    submitId,
    { refetchOnMountOrArgChange: true, refetchOnFocus: true }
  );
  const [add, adding] = useAddMaterialMutation();
  const [mode, setMode] = useState<"form" | "paste" | null>(null);
  const [showOpen, setShowOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div role="status" className="animate-pulse space-y-3">
        <span className="sr-only">{t("Wird geladen…")}</span>
        <div className="h-8 w-40 rounded bg-gray-200" />
        <div className="h-48 rounded-xl bg-gray-200" />
      </div>
    );
  }
  if (!data || error) {
    return (
      <EmptyState
        icon={Boxes}
        title={t("Das Material konnte nicht geladen werden.")}
        action={
          <button
            type="button"
            onClick={() => refetch()}
            className={buttonClasses("secondary")}
          >
            {t("Noch einmal versuchen")}
          </button>
        }
      />
    );
  }

  const { lines, mayManage, dealers, fromOffer, services } = data.data;
  const missing = lines.filter((line) => !isHere(line)).length;
  const shown = showOpen ? lines.filter((line) => !isHere(line)) : lines;
  const save = async (
    input: { lines: MaterialInput[]; origin?: "pasted" } | { fromOffer: true }
  ): Promise<boolean> => {
    setProblem(null);
    const result = await add({ submitId, ...input });
    if ("error" in result) {
      setProblem(answerText(result.error));
      return false;
    }
    return true;
  };

  const buttons = mayManage && mode === null && (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
      {fromOffer > 0 && (
        <button
          type="button"
          disabled={adding.isLoading}
          onClick={() => save({ fromOffer: true })}
          className={buttonClasses(lines.length ? "secondary" : "primary")}
        >
          {t(`Aus dem Angebot übernehmen (${fromOffer})`)}
        </button>
      )}
      <button
        type="button"
        onClick={() => setMode("form")}
        className={buttonClasses(
          lines.length || fromOffer ? "secondary" : "primary"
        )}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("Material hinzufügen")}
      </button>
      <button
        type="button"
        onClick={() => setMode("paste")}
        className={buttonClasses("secondary")}
      >
        <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
        {t("Aus Tabelle einfügen")}
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      {lines.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-lg font-semibold text-gray-900" role="status">
            {t(hereLabel(lines))}
          </p>
          {(missing > 0 || showOpen) && missing < lines.length && (
            <button
              type="button"
              aria-pressed={showOpen}
              onClick={() => setShowOpen((open) => !open)}
              className={buttonClasses("quiet", "text-cyan-700")}
            >
              {t(showOpen ? "Alles zeigen" : "Nur was noch fehlt")}
            </button>
          )}
        </div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        {lines.length === 0 && mode === null ? (
          <EmptyState
            icon={Boxes}
            title={t("Noch kein Material")}
            action={buttons}
          >
            {t(
              mayManage
                ? "Hier steht, was für dieses Projekt gebraucht wird und wo es liegt."
                : "Sobald das Büro etwas einträgt, sehen Sie es hier."
            )}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-gray-100">
            {materialParts(shown, services).flatMap((part) => [
              ...(part.name
                ? [
                    <li
                      key={`part:${part.key}`}
                      className="bg-gray-50 px-3 py-2 sm:px-4"
                    >
                      <h3 className="break-words text-sm font-semibold text-gray-900">
                        {part.key ? part.name : t(part.name)}{" "}
                        <span className="font-normal text-gray-600">
                          ({t(hereLabel(part.lines))})
                        </span>
                      </h3>
                    </li>,
                  ]
                : []),
              ...part.lines.map((row) => (
                <MaterialRow
                  key={row._id}
                  submitId={submitId}
                  row={row}
                  mayManage={mayManage}
                  dealers={dealers}
                  services={services}
                />
              )),
            ])}
            {shown.length === 0 && lines.length > 0 && (
              <li className="p-4 text-sm text-gray-600">
                {t("Alles ist da.")}
              </li>
            )}
          </ul>
        )}
      </div>

      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(problem)}
        </p>
      )}
      {mode === "form" && (
        <MaterialForm
          dealers={dealers}
          services={services}
          isSaving={adding.isLoading}
          onSave={(input) => save({ lines: [input] })}
          onClose={() => setMode(null)}
        />
      )}
      {mode === "paste" && (
        <MaterialPaste
          isSaving={adding.isLoading}
          onSave={(input) => save({ lines: input, origin: "pasted" })}
          onClose={() => setMode(null)}
        />
      )}
      {lines.length > 0 && (
        <div className="flex sm:justify-start">{buttons}</div>
      )}
    </div>
  );
};

/** Tab „Material“ of an Anfrage: what is needed, and where it is. */
export const SubmitMaterial = ({
  params: { id },
}: {
  params: { id: string };
}) => (
  <SubmitTabPage submitId={id} tab="material">
    <Material submitId={id} />
  </SubmitTabPage>
);

export default SubmitMaterial;

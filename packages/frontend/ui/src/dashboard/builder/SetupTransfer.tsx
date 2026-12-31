import {
  type PackageAnswer,
  useApplySetupPackageMutation,
  useLazyGetSetupPackageQuery,
} from "@com.synergy/frontend-backend-dashboard/api/builder";
import type { SetupPackage } from "@com.synergy/frontend-backend-dashboard/builder/setupPackage";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Download, Upload } from "lucide-react";
import { useState } from "react";
import { bookingProblem } from "../calendar/bookingTexts";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { saveBlob } from "../shared/files/useDownload";
import { ChangeList } from "./ChangeList";
import { FileButton } from "./FileButton";
import { checkClasses } from "./formClasses";
import { NO_SETUP_FILE, readSetupFile, setupFileName } from "./setupFile";
import { useT } from "../shared/language/useT";

const FAILED = "Das hat nicht geklappt. Bitte gleich noch einmal versuchen.";

/** The setup as a file: take it along, or put one in. */
export const SetupTransfer = () => {
  const t = useT();
  const [load, loading] = useLazyGetSetupPackageQuery();
  const [apply, applying] = useApplySetupPackageMutation();
  const [setup, setSetup] = useState<SetupPackage | null>(null);
  const [found, setFound] = useState<PackageAnswer | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const start = () => {
    setFound(null);
    setMessage(null);
    setProblem(null);
  };
  const download = async () => {
    start();
    const answer = await load();
    if (!answer.data) {
      setProblem(FAILED);
      return;
    }
    const file = answer.data.data;
    saveBlob(
      new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
      setupFileName(file)
    );
    setMessage("Heruntergeladen.");
  };
  const look = async (file: File) => {
    start();
    const read = await readSetupFile(file);
    if (!read) {
      setProblem(NO_SETUP_FILE);
      return;
    }
    const answer = await apply({ package: read, isTry: true });
    if ("error" in answer || !answer.data) {
      setProblem(bookingProblem(answer.error, FAILED));
      return;
    }
    setSetup(read);
    setFound(answer.data.data);
    setLeft([]);
  };
  const parts = found?.parts.filter(({ changes }) => changes.length) ?? [];
  const chosen = parts.filter(({ area }) => !left.includes(area));
  const take = async () => {
    setProblem(null);
    const answer = await apply({
      package: setup,
      areas: chosen.map(({ area }) => area),
      isTry: false,
    });
    if ("error" in answer || !answer.data) {
      setProblem(bookingProblem(answer.error, FAILED));
      return;
    }
    const wrong = answer.data.data.parts.filter((part) => part.problem);
    setFound(null);
    setSetup(null);
    setMessage(
      wrong.length
        ? t(
            `Übernommen, außer: ${wrong.map(({ name, problem: why }) => `${t(name)} (${t(why)})`).join(" ")}`
          )
        : "Übernommen. Jede Änderung steht im Verlauf und lässt sich zurückholen."
    );
  };

  return (
    <Card title={t("Einstellungen mitnehmen")}>
      <p className="mb-3 max-w-prose text-sm text-gray-700">
        {t(
          "Laden Sie Ihre Einstellungen als Datei herunter, zum Beispiel für eine andere Firma. Personen, Kunden, Firmendaten und Preise sind nicht dabei."
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={loading.isFetching}
          onClick={() => void download()}
          className={buttonClasses("secondary")}
        >
          <Download className="h-4 w-4" aria-hidden />
          {t("Herunterladen")}
        </button>
        <FileButton
          accept=".json,application/json"
          disabled={applying.isLoading}
          onFile={(file) => void look(file)}
        >
          <Upload className="h-4 w-4" aria-hidden />
          {t("Datei übernehmen")}
        </FileButton>
      </div>
      <div role="status" className="mt-3 text-sm text-gray-700">
        {t(message)}
        {problem && <span className="text-red-700">{t(problem)}</span>}
        {applying.isLoading && !found && t("Wird angesehen …")}
      </div>
      {found && (
        <div className="mt-3 border-t border-gray-100 pt-3">
          <p className="font-medium text-gray-900">
            {t(`${found.name}, vom ${formatDay(found.madeAt.slice(0, 10))}`)}
          </p>
          <p className="mb-3 max-w-prose text-sm text-gray-600">
            {t(
              "Noch ist nichts geändert. Was Sie schon haben, bleibt: Es kommt nur etwas dazu oder wird umgestellt. Regeln kommen ausgeschaltet an."
            )}
          </p>
          {!parts.length && (
            <p className="text-sm text-gray-700">
              {t("In der Datei steht nichts, was hier anders ist.")}
            </p>
          )}
          <ul className="space-y-3">
            {found.parts.map(({ area, name, changes, problem: why }) =>
              changes.length ? (
                <li key={area}>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 font-medium text-gray-900">
                    <input
                      type="checkbox"
                      checked={!left.includes(area)}
                      onChange={(event) =>
                        setLeft(
                          event.target.checked
                            ? left.filter((other) => other !== area)
                            : [...left, area]
                        )
                      }
                      className={checkClasses}
                    />
                    {t(name)}
                  </label>
                  <ChangeList changes={changes} limit={10} />
                </li>
              ) : (
                why && (
                  <li key={area} className="text-sm text-gray-600">
                    <span className="font-medium">{t(name)}:</span> {t(why)}
                  </li>
                )
              )
            )}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {parts.length > 0 && (
              <button
                type="button"
                disabled={!chosen.length || applying.isLoading}
                onClick={() => void take()}
                className={buttonClasses("primary")}
              >
                {t(applying.isLoading ? "Wird übernommen …" : "Übernehmen")}
              </button>
            )}
            <button
              type="button"
              onClick={start}
              className={buttonClasses("quiet")}
            >
              {t("Abbrechen")}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
};

export default SetupTransfer;

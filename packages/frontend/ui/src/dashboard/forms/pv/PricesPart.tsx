import { Download, Loader2, Trash2, Upload } from "lucide-react";
import { type ChangeEvent, useState } from "react";
import {
  type ListedConfigurator,
  useRemovePvConfiguratorPricesMutation,
  useUploadPvConfiguratorPricesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/pvConfigurators";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { PRICE_DISPLAYS } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { samplePriceList } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/samplePriceList";
import {
  ActionButton,
  Choice,
  Hint,
  ProblemText,
  Question,
} from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { buttonClasses } from "../../shared/page/classes";
import { NumberField } from "../NumberField";
import type { PartProps } from "./parts";
import { useT } from "../../shared/language/useT";

const FAILED = "Das hat nicht geklappt. Bitte gleich noch einmal versuchen.";
const NO_LIST =
  "Das ist keine Preisdatei. Bitte die ausgefüllte Muster-Datei auswählen.";

function downloadSample() {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(samplePriceList(todayInVienna()), null, 1)], {
      type: "application/json",
    })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "preisliste-muster.json";
  link.click();
  URL.revokeObjectURL(url);
}

/** Holds at once, unlike everything else on the page. */
const PriceList = ({ id, prices }: ListedConfigurator) => {
  const t = useT();
  const [upload, uploading] = useUploadPvConfiguratorPricesMutation();
  const [remove, removing] = useRemovePvConfiguratorPricesMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const isBusy = uploading.isLoading || removing.isLoading;

  const show = (result: object, worked: string) => {
    const failed = "error" in result;
    setProblem(failed ? settingsProblem(result.error, FAILED).message : null);
    setDone(failed ? "" : worked);
  };
  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setDone("");
    setProblem(null);
    try {
      const list: unknown = JSON.parse(await file.text());
      show(await upload({ id, list }), t("Die neue Preisliste gilt ab jetzt."));
    } catch {
      setProblem(NO_LIST);
    } finally {
      // The same file can be picked again after it was corrected.
      input.value = "";
    }
  };
  return (
    <Card title={t("Preisliste")}>
      {prices ? (
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          {[
            [t("Stand der Preise"), formatDay(prices.stand)],
            [t("Systeme"), prices.systems.join(", ")],
            [
              t("Rechnet bis"),
              t(
                `${prices.maxKwp} kWp und ${prices.maxStorageKwh} kWh Speicher`
              ),
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-gray-600">{t(label)}</dt>
              <dd className="break-words font-medium text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-gray-600">
          {t(
            "Noch keine Preisliste. Statt eines Preises steht im Konfigurator, dass Sie ein persönliches Angebot machen."
          )}
        </p>
      )}
      <ProblemText className="mt-3">{t(problem)}</ProblemText>
      <p role="status" className="mt-3 text-sm text-green-800 empty:hidden">
        {t(done)}
      </p>
      {isAsking ? (
        <div className="mt-3">
          <Question
            confirm={t("Ja, löschen")}
            variant="danger"
            isBusy={isBusy}
            onCancel={() => setIsAsking(false)}
            onConfirm={async () => {
              show(await remove(id), t("Die Preisliste ist gelöscht."));
              setIsAsking(false);
            }}
          >
            {t(
              "Preisliste löschen? Besucher sehen dann ab sofort keine Preise mehr."
            )}
          </Question>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <label
            className={buttonClasses(
              "secondary",
              `focus-within:ring-2 focus-within:ring-cyan-700 ${
                isBusy ? "pointer-events-none opacity-60" : "cursor-pointer"
              }`
            )}
          >
            {uploading.isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            {t(prices ? "Neue Preisliste hochladen" : "Preisliste hochladen")}
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              disabled={isBusy}
              onChange={pickFile}
            />
          </label>
          <ActionButton
            variant="quiet"
            icon={Download}
            onClick={downloadSample}
          >
            {t("Muster-Datei herunterladen")}
          </ActionButton>
          {prices && (
            <ActionButton
              variant="quiet"
              icon={Trash2}
              disabled={isBusy}
              onClick={() => setIsAsking(true)}
            >
              {t("Preisliste löschen")}
            </ActionButton>
          )}
        </div>
      )}
      <Hint>
        {t(
          "Gilt sofort, auch ohne „Speichern“. Die Liste selbst sieht niemand, der den Fragebogen ausfüllt."
        )}
      </Hint>
    </Card>
  );
};

export const PricesPart = ({
  configurator,
  draft: { prices },
  errors,
  onChange,
}: PartProps & { configurator: ListedConfigurator }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      <PriceList {...configurator} />
      <Card title={t("Was Besucher sehen")}>
        <Choice
          label={t("Was Besucher sehen")}
          options={t.all(PRICE_DISPLAYS)}
          value={prices.show}
          onChange={(show) => onChange({ prices: { ...prices, show } })}
        />
        <p className="mt-3 text-sm text-gray-600">
          {t(
            prices.show === "none"
              ? "Besucher sehen keinen Preis. In der E-Mail ans Büro steht er trotzdem, wenn es eine Preisliste gibt."
              : "Der Preis ist immer unverbindlich. Das steht auch dabei."
          )}
        </p>
        <div className="mt-4 flex flex-wrap gap-4">
          {prices.show === "range" && (
            <NumberField
              className="w-44"
              label={t("Nach unten und oben")}
              unit="%"
              value={prices.rangePercent}
              error={t(errors["prices.rangePercent"])}
              onChange={(rangePercent) =>
                onChange({ prices: { ...prices, rangePercent } })
              }
            />
          )}
          <NumberField
            className="w-44"
            label={t("Umsatzsteuer")}
            unit="%"
            help={t("Für Privatkunden")}
            value={prices.vatPercent}
            error={t(errors["prices.vatPercent"])}
            onChange={(vatPercent) =>
              onChange({ prices: { ...prices, vatPercent } })
            }
          />
        </div>
      </Card>
    </div>
  );
};

export default PricesPart;

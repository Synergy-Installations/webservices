"use client";

import { useState } from "react";
import { useTellImportMutation } from "@com.synergy/frontend-backend-dashboard/api/imports";
import { formatDollars } from "@com.synergy/frontend-backend-dashboard/ai/prices";
import { readingCost } from "@com.synergy/frontend-backend-dashboard/dataImport/readingCost";
import type {
  ImportReading,
  ImportRunView,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import type { ImportTarget } from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText } from "../offers/fields";
import { problemOf } from "../offers/problem";
import { useT } from "../shared/language/useT";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { TargetChoice } from "./TargetChoice";

/** PDF, photos and texts: what Claude is to look for, and what it costs. */
export const ReadingCard = ({
  run,
  targets,
}: {
  run: ImportRunView;
  targets: readonly ImportTarget[];
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const [tell, { isLoading, error }] = useTellImportMutation();
  const [chosen, setChosen] = useState<Record<string, ImportTarget[]>>({});
  const open = run.readings.filter(({ state }) => state !== "done");
  const asked = open.filter(({ id }) => chosen[id]?.length);
  const cost = asked.reduce((sum, reading) => sum + readingCost(reading), 0);

  if (!isOn("dataImportReading")) {
    return (
      <Card title={t("PDF und Fotos")}>
        <p className="max-w-prose break-words text-sm text-gray-700">
          {t(
            "Diese Dateien sind keine Tabellen. Claude kann sie lesen, wenn Sie das unter „Funktionen“ einschalten."
          )}{" "}
          <span className="text-gray-600">
            {run.readings.map(({ name }) => name).join(", ")}
          </span>
        </p>
        <p className="mt-2 text-sm">
          <Link
            href="/dashboard/einstellungen/funktionen"
            className={linkClasses}
          >
            {t("Zu den Funktionen")}
          </Link>
        </p>
      </Card>
    );
  }
  return (
    <Card title={t("Von Claude lesen lassen")}>
      <p className="max-w-prose text-sm text-gray-700">
        {t(
          "Dafür geht der ganze Inhalt dieser Dateien an Claude, auch Namen und Telefonnummern auf Fotos und in PDF. Danach sehen Sie jeden gelesenen Wert und wo er stand, bevor etwas übernommen wird."
        )}
      </p>
      <ul className="mt-3 divide-y divide-gray-100">
        {run.readings.map((reading) => (
          <li key={reading.id} className="py-3">
            <p className="break-words text-sm font-medium text-gray-900">
              {reading.name}
              <span className="font-normal text-gray-600">
                {" · "}
                <About reading={reading} />
              </span>
            </p>
            {reading.problem && (
              <ProblemText className="mt-1">{t(reading.problem)}</ProblemText>
            )}
            {reading.state !== "done" && (
              <div className="mt-2">
                <TargetChoice
                  label={t("Was soll Claude darin suchen?")}
                  allowed={targets}
                  value={chosen[reading.id] ?? []}
                  disabled={isLoading}
                  onChange={(next) =>
                    setChosen((before) => ({ ...before, [reading.id]: next }))
                  }
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      {open.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <ActionButton
            variant={asked.length ? "primary" : "secondary"}
            isBusy={isLoading}
            disabled={!asked.length}
            onClick={() =>
              tell({ id: run._id, step: { do: "read", readings: chosen } })
            }
          >
            {t("Lesen lassen")}
          </ActionButton>
          {asked.length > 0 && (
            <span className="text-sm text-gray-600">
              {t(`Kostet etwa ${formatDollars(cost)}.`)}
            </span>
          )}
        </div>
      )}
      <ProblemText className="mt-2">
        {t(error ? problemOf(error).message : null)}
      </ProblemText>
    </Card>
  );
};

const About = ({ reading }: { reading: ImportReading }) => {
  const t = useT();
  if (reading.state === "done") {
    return (
      <>
        {t(
          reading.found === 1
            ? "1 Eintrag gelesen"
            : `${reading.found} Einträge gelesen`
        )}
      </>
    );
  }
  return (
    <>
      {reading.type === "application/pdf"
        ? t(reading.pages === 1 ? "1 Seite" : `${reading.pages} Seiten`)
        : t(reading.type === "text" ? "Text" : "Foto")}
    </>
  );
};

"use client";

import type { PlannedServices } from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";
import { workingDaysLabel } from "./bookingTexts";

/**
 * What the appointment is about. If no team can do everything, how the work
 * could be split: a suggestion, the office chooses.
 */
export const ServicesOfPlan = ({
  services: { all, chosen, missing, split },
  onChoose,
}: {
  services: PlannedServices;
  /** [] = all services; with the team that can do it, if it is only one. */
  onChoose: (serviceKeys: string[], teamId?: string) => void;
}) => {
  const t = useT();
  const isPart = chosen.length > 0;
  const names = all
    .filter(({ key }) => !isPart || chosen.includes(key))
    .map(({ name }) => name)
    .join(", ");
  return (
    <div className="mb-3 text-sm text-gray-700">
      <p>
        {t(isPart ? "Nur für:" : "Auftrag:")}{" "}
        <strong className="font-medium text-gray-900">{names}</strong>
      </p>
      {missing.length > 0 && (
        <p className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
          {t(
            `Noch nicht eingetragen: ${missing.join(", ")}. Die Dauer ist deshalb nur geschätzt.`
          )}
        </p>
      )}
      {isPart && (
        <button
          type="button"
          onClick={() => onChoose([])}
          className={buttonClasses("flush", "mt-1")}
        >
          {t("Doch alles in einem Termin planen")}
        </button>
      )}
      {split && !isPart && (
        <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
          <p className="font-medium">
            {t("Kein Team kann alles allein. Vorschlag: aufteilen")}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {split.map(({ services, teams, days }, index) => (
              <li
                key={services[0].key}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="min-w-0 flex-1 basis-48">
                  <strong className="font-medium">
                    {t(`${index + 1}. Termin:`)}
                  </strong>{" "}
                  {services.map(({ name }) => name).join(", ")} (
                  {t(workingDaysLabel(days))})
                  <span className="block">
                    {teams.length
                      ? teams.map(({ name }) => name).join(", ")
                      : t("Dafür braucht es mehrere Teams zusammen.")}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChoose(
                      services.map(({ key }) => key),
                      teams.length === 1 ? teams[0].id : undefined
                    )
                  }
                  className={buttonClasses("secondary")}
                >
                  {t("Nur das planen")}
                  <span className="sr-only">
                    : {services.map(({ name }) => name).join(", ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2">
            {t(
              "Im Kalender hat jede Anfrage einen Termin. Den anderen Teil tragen Sie beim passenden Schritt mit Datum ein. Oder Sie planen alles zusammen: Dann kommen mehrere Teams an denselben Tagen."
            )}
          </p>
        </div>
      )}
    </div>
  );
};

export default ServicesOfPlan;

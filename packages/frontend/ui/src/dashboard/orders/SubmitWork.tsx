"use client";

import {
  useAddExtraServiceMutation,
  useAddWorkTimeMutation,
  useGetWorkQuery,
} from "@com.synergy/frontend-backend-dashboard/api/work";
import { extraHours } from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import {
  hoursLabel,
  personHours,
  roundHours,
} from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { Clock, HardHat, Plus } from "lucide-react";
import { useState } from "react";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { SubmitTabPage } from "../submits/tabs/SubmitTabPage";
import { answerText } from "./answerText";
import { ExtraServiceCard } from "./ExtraServiceCard";
import { ExtraServiceForm } from "./ExtraServiceForm";
import { WorkTimeForm } from "./WorkTimeForm";
import { WorkTimeRow } from "./WorkTimeRow";
import { useT } from "../shared/language/useT";

const sum = (values: number[]): number =>
  roundHours(values.reduce((all, value) => all + value, 0));

const Work = ({ submitId }: { submitId: string }) => {
  const t = useT();
  const { data, isLoading, error, refetch } = useGetWorkQuery(submitId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const [addService, addingService] = useAddExtraServiceMutation();
  const [addTime, addingTime] = useAddWorkTimeMutation();
  const [isOpen, setIsOpen] = useState<"service" | "time" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div role="status" className="animate-pulse space-y-4">
        <span className="sr-only">{t("Wird geladen…")}</span>
        <div className="h-40 rounded-xl bg-gray-200" />
        <div className="h-40 rounded-xl bg-gray-200" />
      </div>
    );
  }
  if (!data || error) {
    return (
      <EmptyState
        icon={HardHat}
        title={t("Das konnte nicht geladen werden.")}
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

  const { role, services, times, mayManage, mayPrice } = data.data;
  const timeHours = sum(times.map(personHours));
  const serviceHours = sum(
    services.filter((row) => row.state !== "returned").map(extraHours)
  );
  const unchecked = services.filter((row) => row.state === "open").length;
  const run = async (
    action: Promise<{ data: unknown } | { error: unknown }>
  ): Promise<boolean> => {
    setProblem(null);
    const result = await action;
    if ("error" in result) {
      setProblem(answerText(result.error));
      return false;
    }
    return true;
  };
  const addButton = (part: "service" | "time", label: string) =>
    isOpen !== part && (
      <button
        type="button"
        onClick={() => {
          setProblem(null);
          setIsOpen(part);
        }}
        className={buttonClasses("secondary", "mt-3 max-sm:w-full")}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t(label)}
      </button>
    );
  const alert = problem && (
    <p role="alert" className="mt-2 text-sm text-red-700">
      {t(problem)}
    </p>
  );

  return (
    <div className="space-y-4">
      <Card title={t("Zusatzleistungen")} icon={HardHat}>
        <p className="text-sm text-gray-600">
          {services.length === 0
            ? t(
                "Mehrarbeit, die nicht im Auftrag steht: gleich auf der Baustelle eintragen, das Büro prüft sie."
              )
            : [
                t(`Zusammen ${hoursLabel(serviceHours)}`),
                unchecked > 0 &&
                  t(
                    unchecked === 1
                      ? "1 ist noch nicht geprüft"
                      : `${unchecked} sind noch nicht geprüft`
                  ),
              ]
                .filter(Boolean)
                .join(" · ")}
        </p>
        <ul className="-mx-4 mt-2 divide-y divide-gray-100 empty:hidden sm:-mx-5">
          {services.map((row) => (
            <ExtraServiceCard
              key={row._id}
              submitId={submitId}
              row={row}
              mayManage={mayManage}
              mayPrice={mayPrice}
              maySign={mayManage || role === "crew"}
            />
          ))}
        </ul>
        {addButton("service", t("Zusatzleistung eintragen"))}
        {isOpen === "service" && (
          <div className="mt-3">
            <ExtraServiceForm
              submitId={submitId}
              isSaving={addingService.isLoading}
              onClose={() => setIsOpen(null)}
              onSave={(input) => run(addService({ submitId, input }))}
            />
            {alert}
          </div>
        )}
      </Card>

      <Card title={t("Stunden")} icon={Clock}>
        <p className="text-sm text-gray-600">
          {t(
            times.length === 0
              ? "Wer war wann wie lange da? Kunden sehen das nicht."
              : `Zusammen ${hoursLabel(timeHours)}${
                  serviceHours > 0
                    ? `, mit den Zusatzleistungen ${hoursLabel(
                        roundHours(timeHours + serviceHours)
                      )}`
                    : ""
                }`
          )}
        </p>
        <ul className="-mx-4 mt-2 divide-y divide-gray-100 empty:hidden sm:-mx-5">
          {times.map((row) => (
            <WorkTimeRow key={row._id} submitId={submitId} row={row} />
          ))}
        </ul>
        {addButton("time", t("Stunden eintragen"))}
        {isOpen === "time" && (
          <div className="mt-3">
            <WorkTimeForm
              isSaving={addingTime.isLoading}
              onClose={() => setIsOpen(null)}
              onSave={(input) => run(addTime({ submitId, input }))}
            />
            {alert}
          </div>
        )}
      </Card>
    </div>
  );
};

/** Tab „Vor Ort“: Zusatzleistungen and hours, for office and Monteure. */
export const SubmitWork = ({ params: { id } }: { params: { id: string } }) => (
  <SubmitTabPage submitId={id} tab="onSite">
    <Work submitId={id} />
  </SubmitTabPage>
);

export default SubmitWork;

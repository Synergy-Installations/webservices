"use client";

import {
  useGetProjectProcessesQuery,
  useStartProcessMutation,
  useWorkOnProcessesMutation,
} from "@com.synergy/frontend-backend-dashboard/api/processes";
import { isLive } from "@com.synergy/frontend-backend-dashboard/processes/run";
import { Workflow } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ActionButton, ProblemText, SelectField } from "../offers/fields";
import { answerText } from "../orders/answerText";
import { Card } from "../shared/page/Card";
import { useT } from "../shared/language/useT";
import { RunCard } from "./RunCard";

/** While something works in the background, look again. */
const AGAIN_MS = 6_000;
/** So often the page does the work itself, then the hourly run takes over. */
const MAX_WORK = 8;

/**
 * „Läuft gerade“: the processes of a project, for the office. Nothing at all
 * where none has run and none can be started.
 */
export const ProjectProcesses = ({
  submitId,
  className = "",
}: {
  submitId: string;
  className?: string;
}) => {
  const t = useT();
  const wanted = useSearchParams()?.get("ablauf") ?? null;
  const [isBusy, setIsBusy] = useState(false);
  const query = useGetProjectProcessesQuery(submitId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
    pollingInterval: isBusy ? AGAIN_MS : 0,
  });
  const [start, { isLoading: isStarting, error }] = useStartProcessMutation();
  const [work] = useWorkOnProcessesMutation();
  const [chosen, setChosen] = useState("");
  const [showsAll, setShowsAll] = useState(false);
  const data = query.data?.data;

  const isWorking = !!data?.runs.some(
    ({ state, current }) =>
      state === "running" ||
      (state === "waiting" && current?.waitsFor === "work")
  );
  const isPaused = !!data?.isPaused;
  useEffect(() => setIsBusy(isWorking && !isPaused), [isWorking, isPaused]);

  const worked = useRef(0);
  const needsWork = !!data?.needsWork;
  const seenAt = query.fulfilledTimeStamp;
  useEffect(() => {
    if (!needsWork || worked.current >= MAX_WORK) return;
    worked.current += 1;
    void work(submitId);
  }, [needsWork, seenAt, submitId, work]);

  if (!data) {
    return query.isError ? (
      <Card title={t("Abläufe")} icon={Workflow} className={className}>
        <ActionButton onClick={() => void query.refetch()}>
          {t("Noch einmal versuchen")}
        </ActionButton>
      </Card>
    ) : null;
  }
  const { runs, startable, mayManage } = data;
  if (!runs.length && !startable.length) return null;
  const live = runs.filter(({ state }) => isLive(state));
  const isAllShown =
    showsAll ||
    (!!wanted &&
      runs.some(({ _id }) => _id === wanted) &&
      !live.some(({ _id }) => _id === wanted));
  const shown = isAllShown ? runs : live;
  const rest = runs.length - live.length;
  const note = startable.find(({ id }) => id === chosen)?.note;
  return (
    <Card title={t("Abläufe")} icon={Workflow} className={className}>
      {isPaused && (
        <p className="mb-2 text-sm text-amber-900">
          {t("Alle Abläufe sind gerade angehalten.")}
        </p>
      )}
      {shown.length > 0 ? (
        <ul className="divide-y divide-gray-100">
          {shown.map((run) => (
            <RunCard
              key={run._id}
              run={run}
              mayManage={mayManage}
              isWanted={run._id === wanted}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-700">{t("Gerade läuft nichts.")}</p>
      )}
      {(startable.length > 0 || (rest > 0 && !isAllShown)) && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {startable.length > 0 && (
            <>
              <SelectField
                className="w-full sm:w-auto sm:flex-1"
                label={t("Ablauf starten")}
                value={chosen}
                empty={t("Bitte wählen …")}
                options={Object.fromEntries(
                  startable.map(({ id, name }) => [id, name])
                )}
                onChange={setChosen}
              />
              <ActionButton
                disabled={!chosen}
                isBusy={isStarting}
                onClick={async () => {
                  const result = await start({ submitId, processId: chosen });
                  if (!("error" in result)) setChosen("");
                }}
              >
                {t("Starten")}
              </ActionButton>
            </>
          )}
          {rest > 0 && !isAllShown && (
            <ActionButton variant="quiet" onClick={() => setShowsAll(true)}>
              {t(`Frühere zeigen (${rest})`)}
            </ActionButton>
          )}
        </div>
      )}
      {note && <p className="mt-1 text-sm text-gray-600">{note}</p>}
      <ProblemText className="mt-2">
        {error && t(answerText(error))}
      </ProblemText>
    </Card>
  );
};

export default ProjectProcesses;

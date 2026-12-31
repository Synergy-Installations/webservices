"use client";

import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import {
  type ExtraServiceRow,
  useChangeExtraServiceMutation,
  useGetWorkQuery,
} from "@com.synergy/frontend-backend-dashboard/api/work";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Check, HardHat } from "lucide-react";
import { useState } from "react";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { answerText } from "./answerText";
import { ConfirmRow } from "./ConfirmRow";
import { SignPanel } from "../documents/SignPanel";
import { useSignsExtraServices } from "../documents/useSignsExtraServices";
import { extraFacts } from "./ExtraServiceCard";
import { PhotoStrip } from "./PhotoStrip";
import { useT } from "../shared/language/useT";

const SharedService = ({
  submitId,
  row,
}: {
  submitId: string;
  row: ExtraServiceRow;
}) => {
  const t = useT();
  const [change, { isLoading, error }] = useChangeExtraServiceMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const signs = useSignsExtraServices();
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <p className="text-sm text-gray-600">{formatDay(row.day)}</p>
      <p className="!mt-0 whitespace-pre-line break-words font-medium text-gray-900">
        {row.what}
      </p>
      <p className="!mt-0 break-words text-sm text-gray-700">
        {extraFacts(row, t)}
      </p>
      {row.material && (
        <p className="!mt-0 whitespace-pre-line break-words text-sm text-gray-700">
          {t(`Material: ${row.material}`)}
        </p>
      )}
      <PhotoStrip
        submitId={submitId}
        photos={row.photos}
        urlOf={(filePath) =>
          orderFileUrl({ submitId, kind: "extra", itemId: row._id, filePath })
        }
      />
      {row.confirmed ? (
        <p className="flex items-center gap-1.5 text-sm font-medium text-green-800">
          <Check className="h-4 w-4" aria-hidden="true" />
          {t(
            `Bestätigt am ${formatDay(todayInVienna(new Date(row.confirmed.at)))}`
          )}
        </p>
      ) : row.isMine ? (
        <p className="text-sm text-gray-700">
          {t(
            "Sie haben freigegeben. In Ihrer Firma muss noch jemand zustimmen."
          )}
        </p>
      ) : isAsking && signs ? (
        <div className="rounded-lg border border-gray-200 p-3 sm:p-4">
          <SignPanel
            submitId={submitId}
            kind="extraService"
            itemId={row._id}
            onClose={() => setIsAsking(false)}
            onDone={(result) => {
              setIsAsking(false);
              setProblems(result.problems ?? []);
            }}
          />
        </div>
      ) : isAsking ? (
        <ConfirmRow
          question={t(
            "Sie bestätigen, dass diese Arbeit so gemacht wurde. Das lässt sich nicht mehr ändern."
          )}
          yes={t("Ja, bestätigen")}
          isBusy={isLoading}
          onNo={() => setIsAsking(false)}
          onYes={async () => {
            await change({
              submitId,
              serviceId: row._id,
              change: { action: "confirm" },
            });
            setIsAsking(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setIsAsking(true)}
          className={buttonClasses("secondary")}
        >
          {t(signs ? "Ansehen und unterschreiben" : "Bestätigen")}
        </button>
      )}
      {problems.length > 0 && (
        <p role="status" className="text-sm text-gray-700">
          {t(
            "Ihre Unterschrift ist gespeichert. Das PDF dazu schicken wir Ihnen noch."
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t(answerText(error))}
        </p>
      )}
    </li>
  );
};

/**
 * For the customer, in the overview: extra work the office wants them to
 * confirm. Nothing as long as there is none.
 */
export const SharedExtraServices = ({
  submitId,
  className,
}: {
  submitId: string;
  className?: string;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { data } = useGetWorkQuery(submitId, {
    skip: !isOn("extraServices"),
    refetchOnMountOrArgChange: true,
  });
  const services = data?.data.services ?? [];
  if (!isOn("extraServices") || !services.length) return null;
  const waiting = services.filter((row) => !row.confirmed).length;
  return (
    <Card
      title={t("Zusätzliche Arbeiten")}
      icon={HardHat}
      highlight={waiting > 0}
      className={className}
    >
      {waiting > 0 && (
        <p className="mb-3 text-sm text-gray-700">
          {t(
            "Bitte sehen Sie sich das an und bestätigen Sie es. Stimmt etwas nicht, schreiben Sie uns unter „Nachrichten“."
          )}
        </p>
      )}
      <ul className="divide-y divide-gray-100">
        {services.map((row) => (
          <SharedService key={row._id} submitId={submitId} row={row} />
        ))}
      </ul>
    </Card>
  );
};

export default SharedExtraServices;

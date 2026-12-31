"use client";

import { useState } from "react";
import {
  useAskToCloseMutation,
  useGetClosingQuery,
  useTakeBackClosingMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companyData";
import {
  type ClosingPage,
  MAX_CLOSING_REASON,
} from "@com.synergy/frontend-backend-dashboard/companies/closing";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { dayText } from "../../billing/texts";
import {
  ActionButton,
  Hint,
  ProblemText,
  Question,
  TextField,
} from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { SettingsLoading } from "../SettingsLoading";
import { settingsProblem } from "../settingsProblem";
import { EndLists } from "./EndLists";

const FAILED = "Das hat nicht geklappt. Bitte gleich noch einmal versuchen.";

/** „Firma schließen“: asks for it, and takes it back. */
export const ClosingCard = () => {
  const query = useGetClosingQuery();
  const page = query.data?.data;
  // SYNERGIE itself has nothing to close.
  if ((query.error as { status?: unknown } | undefined)?.status === 404) {
    return null;
  }
  return (
    <Card title="Firma schließen">
      {!page ? (
        <SettingsLoading query={query} />
      ) : page.closing ? (
        <Asked page={page} closing={page.closing} />
      ) : (
        <Ask page={page} />
      )}
    </Card>
  );
};

const Asked = ({
  page,
  closing,
}: {
  page: ClosingPage;
  closing: NonNullable<ClosingPage["closing"]>;
}) => {
  const [takeBack, { isLoading, error }] = useTakeBackClosingMutation();
  const { isOn } = useFeatures();
  return (
    <div className="flex flex-col gap-4">
      <Hint title={`„${page.company}“ wird geschlossen`}>
        <p>
          {closing.askedBy} hat das am {dayText(closing.askedAt)} beantragt. Ab{" "}
          {dayText(closing.deleteFrom)} löschen wir die Daten. Bis dahin können
          Sie weiterarbeiten und es zurücknehmen.
        </p>
        {isOn("dataExport") && (
          <p className="mt-2">
            Holen Sie sich vorher Ihre Daten, oben auf dieser Seite.
          </p>
        )}
      </Hint>
      <EndLists list={page.list} />
      <div>
        <ActionButton
          variant="primary"
          isBusy={isLoading}
          onClick={() => takeBack()}
        >
          Doch nicht schließen
        </ActionButton>
      </div>
      <ProblemText>
        {error ? settingsProblem(error, FAILED).message : null}
      </ProblemText>
    </div>
  );
};

const Ask = ({ page }: { page: ClosingPage }) => {
  const [ask, { isLoading, error }] = useAskToCloseMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-sm text-gray-700">
        Sie brauchen das Dashboard nicht mehr? Beantragen Sie hier, dass wir den
        Bereich Ihrer Firma schließen und die Daten löschen. Sie haben dann{" "}
        {page.days} Tage Zeit, es sich anders zu überlegen.
      </p>
      {page.whyNot ? (
        <p className="max-w-prose text-sm text-gray-900">{page.whyNot}</p>
      ) : isAsking ? (
        <Question
          confirm="Ja, Schließen beantragen"
          variant="danger"
          isBusy={isLoading}
          onConfirm={() => ask({ reason })}
          onCancel={() => setIsAsking(false)}
        >
          <p className="font-semibold">„{page.company}“ schließen?</p>
          <p className="mb-3 mt-1 max-w-prose">
            Nach {page.days} Tagen werden diese Daten gelöscht. Das lässt sich
            dann nicht mehr rückgängig machen. Alle Administratoren bekommen
            eine E-Mail. Die Konten Ihrer Leute bleiben bestehen.
          </p>
          <EndLists list={page.list} />
          <TextField
            className="mt-4"
            label="Warum? (freiwillig)"
            rows={2}
            maxLength={MAX_CLOSING_REASON}
            value={reason}
            onChange={setReason}
          />
          <ProblemText className="mt-2">
            {error ? settingsProblem(error, FAILED).message : null}
          </ProblemText>
        </Question>
      ) : (
        <div>
          <ActionButton onClick={() => setIsAsking(true)}>
            Firma schließen …
          </ActionButton>
        </div>
      )}
    </div>
  );
};

export default ClosingCard;

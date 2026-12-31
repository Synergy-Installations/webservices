"use client";

import { useState } from "react";
import {
  useDeleteCompanyMutation,
  useGetDeletionQuery,
} from "@com.synergy/frontend-backend-dashboard/api/companyData";
import type { OpenedCompany } from "@com.synergy/frontend-backend-dashboard/api/companies";
import type { DeletionPage } from "@com.synergy/frontend-backend-dashboard/companies/closing";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { dayText } from "../../billing/texts";
import {
  ActionButton,
  Hint,
  ProblemText,
  Question,
  TextField,
} from "../../offers/fields";
import { EndLists } from "../../settings/data/EndLists";
import { SettingsLoading } from "../../settings/SettingsLoading";
import {
  type SettingsProblem,
  settingsProblem,
} from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { useT } from "../../shared/language/useT";

/** „Firma löschen“: what goes and what stays, then the name typed by hand. */
export const DeleteCard = ({ company }: { company: OpenedCompany }) => {
  const t = useT();
  const query = useGetDeletionQuery(company.id);
  const page = query.data?.data;
  return (
    <Card title={t("Firma löschen")}>
      {!page ? (
        <SettingsLoading query={query} />
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <WhereItStands page={page} />
          {page.whyNot ? (
            !page.deletion?.finishedAt && (
              <p className="max-w-prose text-gray-700">{t(page.whyNot)}</p>
            )
          ) : (
            <>
              <EndLists list={page.list} />
              <Delete id={company.id} name={company.name} page={page} />
            </>
          )}
        </div>
      )}
    </Card>
  );
};

const WhereItStands = ({ page }: { page: DeletionPage }) => {
  const t = useT();
  const { closing, deletion } = page;
  if (deletion?.finishedAt) {
    return (
      <div className="max-w-prose text-gray-900">
        <p>
          {t(
            `Die Daten dieser Firma sind seit ${dayText(deletion.finishedAt)} gelöscht.`
          )}
        </p>
        <p className="mt-1 text-gray-600">
          {t(
            deletion.areFilesGone
              ? "Auch die Dateien sind aus dem Speicher gelöscht."
              : "Die Dateien löscht der Speicher in den nächsten Nächten."
          )}
          {deletion.keptUntil &&
            t(
              ` Rechnungen bleiben bis ${formatDay(deletion.keptUntil)} aufbewahrt.`
            )}
        </p>
      </div>
    );
  }
  if (deletion) {
    return (
      <Hint title={t("Das Löschen ist noch nicht fertig")}>
        {t(
          `Es wurde am ${dayText(deletion.startedAt)} begonnen. Bitte noch einmal auf „Löschen“ klicken, dann geht es weiter.`
        )}
      </Hint>
    );
  }
  return closing ? (
    <div className="max-w-prose text-gray-900">
      <p>
        {t(
          `${closing.askedBy} hat am ${dayText(closing.askedAt)} beantragt, die Firma zu schließen.`
        )}
      </p>
      {closing.reason && (
        <p className="mt-1 whitespace-pre-wrap break-words text-gray-600">
          {t(`Grund: ${closing.reason}`)}
        </p>
      )}
    </div>
  ) : null;
};

const Delete = ({
  id,
  name,
  page,
}: {
  id: string;
  name: string;
  page: DeletionPage;
}) => {
  const t = useT();
  const [remove] = useDeleteCompanyMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<SettingsProblem | null>(null);

  const work = async () => {
    setProblem(null);
    setIsWorking(true);
    // Piece by piece, until the server says that nothing is left.
    for (;;) {
      const result = await remove({ id, name: typed });
      if ("error" in result) {
        setProblem(
          settingsProblem(
            result.error,
            "Das Löschen wurde unterbrochen. Bitte noch einmal klicken, dann geht es weiter."
          )
        );
        break;
      }
      if (result.data!.data.isDone) break;
    }
    setIsWorking(false);
  };

  if (!isAsking) {
    return (
      <div>
        <ActionButton variant="danger" onClick={() => setIsAsking(true)}>
          {t(page.deletion?.finishedAt ? "Rest löschen …" : "Löschen …")}
        </ActionButton>
      </div>
    );
  }
  return (
    <Question
      confirm={t("Endgültig löschen")}
      variant="danger"
      isBusy={isWorking}
      onConfirm={work}
      onCancel={() => {
        setIsAsking(false);
        setProblem(null);
      }}
    >
      <p className="font-semibold">{t(`Die Daten von „${name}“ löschen?`)}</p>
      <p className="mb-3 mt-1 max-w-prose">
        {t(
          "Das lässt sich nicht rückgängig machen. Die Firma ist sofort geschlossen, und ihre Leute kommen nicht mehr hinein."
        )}
      </p>
      <TextField
        label={t("Zur Sicherheit den Namen der Firma eintippen")}
        value={typed}
        error={problem?.fields.name}
        onChange={setTyped}
      />
      {isWorking && (
        <p role="status" className="mt-2 text-gray-600">
          {t("Wird gelöscht. Bitte die Seite offen lassen.")}
        </p>
      )}
      <ProblemText className="mt-2">
        {t(problem && !problem.fields.name ? problem.message : null)}
      </ProblemText>
    </Question>
  );
};

export default DeleteCard;

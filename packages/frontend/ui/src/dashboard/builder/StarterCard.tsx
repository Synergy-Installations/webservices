import {
  useGetStarterQuery,
  useSaveStarterMutation,
} from "@com.synergy/frontend-backend-dashboard/api/builder";
import {
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useState } from "react";
import { AskFirst } from "../calendar/AskFirst";
import { bookingProblem } from "../calendar/bookingTexts";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { FileButton } from "./FileButton";
import { NO_SETUP_FILE, readSetupFile } from "./setupFile";
import { useT } from "../shared/language/useT";

/** „Startpaket“: menu, fields, roles, texts … a new company begins with. */
export const StarterCard = ({ kind }: { kind: NewCompanyKind }) => {
  const t = useT();
  const { data, isError } = useGetStarterQuery();
  const [save, { isLoading }] = useSaveStarterMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const starter = data?.data[kind];
  const put = async (setup: unknown) => {
    setProblem(null);
    const answer = await save({ kind, package: setup });
    if ("error" in answer) {
      setProblem(
        bookingProblem(
          answer.error,
          "Nicht gespeichert. Bitte gleich noch einmal versuchen."
        )
      );
    }
  };
  return (
    <Card title={t(`Startpaket: ${NEW_COMPANY_KINDS[kind]}`)} className="mt-6">
      <p className="mb-3 max-w-prose text-sm text-gray-700">
        {t(
          "Menü, eigene Felder, Rollen, Texte, Vorlagen und Regeln, mit denen eine neue Firma beginnt. Sie kann alles davon ändern. Firmen, die es schon gibt, bleiben, wie sie sind."
        )}
      </p>
      <p className="mb-3 text-sm font-medium text-gray-900">
        {t(
          isError
            ? "Das Startpaket konnte nicht geladen werden."
            : !data
              ? "Wird geladen …"
              : starter
                ? `${starter.name}, vom ${formatDay(starter.madeAt.slice(0, 10))}`
                : "Noch keines. Neue Firmen beginnen mit den Standards von oben."
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <AskFirst
          disabled={isLoading}
          className={buttonClasses("secondary")}
          question={t(
            "Ihre Einstellungen von jetzt als Startpaket nehmen? Personen, Kunden und Preise sind nicht dabei."
          )}
          yes={t("Ja, übernehmen")}
          onYes={() => put("own")}
        >
          {t("Eigene Einstellungen nehmen")}
        </AskFirst>
        <FileButton
          accept=".json,application/json"
          disabled={isLoading}
          onFile={async (file) => {
            const setup = await readSetupFile(file);
            if (setup) await put(setup);
            else setProblem(NO_SETUP_FILE);
          }}
        >
          {t("Datei nehmen")}
        </FileButton>
        {starter && (
          <AskFirst
            disabled={isLoading}
            className={buttonClasses("quiet", "!text-red-700")}
            question={t("Startpaket entfernen?")}
            yes={t("Ja, entfernen")}
            onYes={() => put(null)}
          >
            {t("Entfernen")}
          </AskFirst>
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </Card>
  );
};

export default StarterCard;

import { useGetFormQuestionsQuery } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import { useCreateServiceFormMutation } from "@com.synergy/frontend-backend-dashboard/api/services";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import { questionsOf } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { serviceStarter } from "@com.synergy/frontend-backend-dashboard/services/starters";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { FORMS_HREF } from "../forms/addresses";
import { Field } from "../orders/Field";
import { settingsProblem } from "../settings/settingsProblem";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Which questions a customer gets for this service. */
export const QuestionnairePart = ({
  service,
  isStored,
  onLink,
}: {
  service: Service;
  /** Only then the server knows what to make the questionnaire from. */
  isStored: boolean;
  onLink: (formId: string, isNew: boolean) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const hasForms = isOn("questionnaires");
  const forms = useGetFormQuestionsQuery(undefined, { skip: !hasForms });
  const [create, { isLoading }] = useCreateServiceFormMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const { formId, starter } = service.questionnaire;
  const list = forms.data?.data ?? [];
  const own = list.find(({ id }) => id === formId);
  if (!hasForms) {
    return (
      <p className="text-sm text-gray-700">
        {t(
          "Eigene Fragebögen sind ausgeschaltet. Sie stehen unter Einstellungen → Funktionen."
        )}
      </p>
    );
  }
  const start = async () => {
    setProblem(null);
    const result = await create({ name: service.name, keys: [service.key] });
    if ("error" in result) setProblem(settingsProblem(result.error).message);
    else if (result.data) onLink(result.data.data.id, true);
  };
  const questions = questionsOf(serviceStarter(starter));
  return (
    <div className="space-y-4">
      <Field
        label={t("Fragebogen dieser Leistung")}
        hint={t("Wer ihn ausfüllt, fragt diese Leistung an.")}
      >
        <select
          value={formId}
          onChange={({ target }) => onLink(target.value, false)}
          className={inputClasses}
        >
          <option value="">{t("noch keiner")}</option>
          {formId && !own && !forms.isLoading && (
            <option value={formId}>{t("Gibt es nicht mehr")}</option>
          )}
          {list.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      {own ? (
        <Link
          href={`${FORMS_HREF}/${own.id}`}
          className={buttonClasses("secondary")}
        >
          {t("Fragebogen bearbeiten")}
        </Link>
      ) : (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
          <p className="text-sm text-gray-900">
            {t(
              questions.length
                ? `Zum Anfangen gibt es einen Fragebogen mit ${questions.length} Fragen.`
                : "Sie fangen mit einem leeren Fragebogen an."
            )}
          </p>
          {questions.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm text-gray-700">
              {questions.slice(0, 6).map(({ key, title }) => (
                <li key={key}>{title}</li>
              ))}
              {questions.length > 6 && <li>…</li>}
            </ul>
          )}
          <button
            type="button"
            disabled={isLoading || !isStored}
            onClick={() => void start()}
            className={buttonClasses("secondary", "mt-3")}
          >
            {isLoading && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {t("Fragebogen anlegen")}
          </button>
          {!isStored && (
            <p className="mt-2 text-sm text-gray-600">
              {t("Bitte zuerst speichern.")}
            </p>
          )}
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </div>
  );
};

export default QuestionnairePart;

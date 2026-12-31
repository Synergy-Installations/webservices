import { useState } from "react";
import { useCreateQuestionnaireMutation } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import {
  STARTER_KEYS,
  type StarterKey,
  STARTERS,
} from "@com.synergy/frontend-backend-dashboard/forms/starters";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText, TextField } from "../offers/fields";
import {
  type SettingsProblem,
  settingsProblem,
} from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { FORMS_HREF } from "./addresses";
import { useT } from "../shared/language/useT";

const FAILED =
  "Der Fragebogen konnte nicht angelegt werden. Bitte gleich noch einmal versuchen.";

const EMPTY = {
  name: "Leer beginnen",
  description: "Eine leere Seite und die Kontaktdaten.",
};

/** A starter and a name, then the editor opens. */
export const NewForm = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const router = useRouter();
  const [create, { isLoading }] = useCreateQuestionnaireMutation();
  const [starter, setStarter] = useState<StarterKey | "">("pv");
  /** Null: the name of the starter. */
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const shownName = name ?? t(starter ? STARTERS[starter].name : "Fragebogen");

  const submit = async () => {
    setProblem(null);
    const result = await create({
      name: shownName,
      ...(starter ? { starter } : {}),
    });
    if ("error" in result) setProblem(settingsProblem(result.error, FAILED));
    else router.push(`${FORMS_HREF}/${result.data.data.id}`);
  };

  return (
    <Card title={t("Neuer Fragebogen")} className="mb-6">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!isLoading) submit();
        }}
      >
        <fieldset>
          <legend className="mb-2 text-sm text-gray-900">
            {t("Womit möchten Sie beginnen? Sie können danach alles ändern.")}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {([...STARTER_KEYS, ""] as const).map((key) => {
              const { name: title, description } = key ? STARTERS[key] : EMPTY;
              return (
                <label
                  key={key}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
                    starter === key
                      ? "border-cyan-700 bg-cyan-50/50"
                      : "border-gray-300 bg-white hover:border-gray-400"
                  }`}
                >
                  <input
                    type="radio"
                    name="starter"
                    checked={starter === key}
                    onChange={() => setStarter(key)}
                    className="mt-0.5 h-5 w-5 shrink-0 border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium text-gray-900">
                      {t(title)}
                    </span>
                    <span className="block text-gray-600">
                      {t(description)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <TextField
          className="mt-4 max-w-md"
          label={t("Name (nur für Sie)")}
          value={shownName}
          maxLength={80}
          error={problem?.fields.name}
          onChange={setName}
        />
        <ProblemText className="mt-3">
          {t(problem && !problem.fields.name ? problem.message : null)}
        </ProblemText>
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
            {t("Anlegen")}
          </ActionButton>
          <ActionButton variant="quiet" disabled={isLoading} onClick={onClose}>
            {t("Abbrechen")}
          </ActionButton>
        </div>
      </form>
    </Card>
  );
};

export default NewForm;

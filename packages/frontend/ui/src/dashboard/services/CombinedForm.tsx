import { useCreateServiceFormMutation } from "@com.synergy/frontend-backend-dashboard/api/services";
import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { checkClasses } from "../builder/formClasses";
import { FORMS_HREF } from "../forms/addresses";
import { TextField } from "../orders/Field";
import { settingsProblem } from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** One questionnaire that first asks „Was brauchen Sie?“. */
export const CombinedForm = ({
  services,
}: {
  /** As they are saved. */
  services: readonly Service[];
}) => {
  const t = useT();
  const router = useRouter();
  const [create, { isLoading }] = useCreateServiceFormMutation();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [left, setLeft] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const keys =
    left ?? services.filter(({ isOn }) => isOn).map(({ key }) => key);
  if (services.length < 2) return null;
  const start = async () => {
    setProblem(null);
    const result = await create({
      name: name.trim() || t("Was brauchen Sie?"),
      keys,
    });
    if ("error" in result) setProblem(settingsProblem(result.error).message);
    else if (result.data) router.push(`${FORMS_HREF}/${result.data.data.id}`);
  };
  return (
    <Card title={t("Ein Fragebogen für alles")} className="mt-8">
      <p className="text-sm text-gray-700">
        {t(
          "Er fragt zuerst „Was brauchen Sie?“ und dann nur, was zur Auswahl gehört. Adresse und Kontakt kommen nur einmal."
        )}
      </p>
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={buttonClasses("secondary", "mt-3")}
        >
          {t("Fragebogen zusammenstellen")}
        </button>
      ) : (
        <div className="mt-3 space-y-3">
          <fieldset>
            <legend className="text-sm font-medium text-gray-900">
              {t("Welche Leistungen?")}
            </legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {services.map((service) => (
                <label
                  key={service.key}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
                >
                  <input
                    type="checkbox"
                    checked={keys.includes(service.key)}
                    onChange={({ target }) =>
                      setLeft(
                        target.checked
                          ? [...keys, service.key]
                          : keys.filter((key) => key !== service.key)
                      )
                    }
                    className={checkClasses}
                  />
                  {service.name}
                </label>
              ))}
            </div>
          </fieldset>
          <TextField
            label={t("Name des Fragebogens")}
            value={name}
            maxLength={100}
            placeholder={t("Was brauchen Sie?")}
            onChange={setName}
          />
          {problem && (
            <p role="alert" className="text-sm text-red-700">
              {t(problem)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isLoading || keys.length < 2}
              onClick={() => void start()}
              className={buttonClasses("secondary")}
            >
              {isLoading && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {t("Anlegen und öffnen")}
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className={buttonClasses("quiet")}
            >
              {t("Abbrechen")}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
};

export default CombinedForm;

import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import { SERVICE_LIMITS } from "@com.synergy/frontend-backend-dashboard/services/definition";
import type { TemplateDefinition } from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { X } from "lucide-react";
import { Pick } from "../builder/rules/RuleInputs";
import { ConditionSelect } from "../orders/ConditionSelect";
import { focusRing, linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** Which Vorlagen the steps of a project of this service come from. */
export const StepsPart = ({
  service,
  templates,
  standardKey,
  error,
  onChange,
}: {
  service: Service;
  templates: readonly TemplateDefinition[];
  standardKey: string;
  error?: string;
  onChange: (part: Partial<Service>) => void;
}) => {
  const t = useT();
  const chosen = service.templates;
  const nameOf = (key: string) =>
    key
      ? (templates.find((template) => template.key === key)?.name ??
        t("Gibt es nicht mehr"))
      : t("Standard-Vorlage");
  const stepsOf = (key: string) =>
    templates.find((template) => template.key === (key || standardKey))
      ?.steps ?? [];
  const left = [
    ["", t("Standard-Vorlage")] as const,
    ...templates.map(({ key, name }) => [key, name] as const),
  ].filter(([key]) => !chosen.some((entry) => entry.key === key));
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {chosen.map((entry) => (
          <li
            key={entry.key || "standard"}
            className="rounded-lg border border-gray-200 bg-white p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 py-2">
                <p className="break-words text-sm font-medium text-gray-900">
                  {nameOf(entry.key)}
                </p>
                <p className="text-sm text-gray-600">
                  {t(`${stepsOf(entry.key).length} Schritte`)}
                </p>
              </div>
              {chosen.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      templates: chosen.filter(({ key }) => key !== entry.key),
                    })
                  }
                  aria-label={t(`„${nameOf(entry.key)}“ entfernen`)}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              )}
            </div>
            <ConditionSelect
              label={t("Wann gilt diese Vorlage?")}
              onlyValues
              value={entry.when}
              onChange={(when) =>
                onChange({
                  templates: chosen.map((other) =>
                    other.key === entry.key
                      ? {
                          ...other,
                          when: typeof when === "string" ? null : when,
                        }
                      : other
                  ),
                })
              }
            />
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {left.length > 0 && chosen.length < SERVICE_LIMITS.templates && (
          <Pick
            label={t("Vorlage hinzufügen")}
            value={" "}
            empty={t("Vorlage hinzufügen …")}
            options={left}
            onChange={(key) =>
              onChange({ templates: [...chosen, { key, when: null }] })
            }
          />
        )}
        <Link
          href="/dashboard/vorlagen"
          className={`${linkClasses} inline-flex min-h-[44px] items-center text-sm`}
        >
          {t("Schritte und Aufgaben ändern")}
        </Link>
      </div>
      <details className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800">
        <summary className={`cursor-pointer py-2 font-medium ${focusRing}`}>
          {t("Alle Schritte ansehen")}
        </summary>
        <ol className="list-decimal space-y-1 pl-5">
          {chosen.flatMap((entry) =>
            stepsOf(entry.key).map(({ key, title }) => (
              <li key={`${entry.key}-${key}`}>{title}</li>
            ))
          )}
        </ol>
      </details>
    </div>
  );
};

export default StepsPart;

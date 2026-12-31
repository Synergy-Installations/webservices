import { Plus, X } from "lucide-react";
import {
  FORM_LIMITS,
  type FormPage,
  PAGE_END,
  type PageJump,
  type QuestionnaireDefinition,
  questionsBefore,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { changePage } from "@com.synergy/frontend-backend-dashboard/forms/edit";
import { pageName } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { ActionButton, SelectField, TextField } from "../offers/fields";
import { buttonClasses } from "../shared/page/classes";
import { ConditionEditor } from "./ConditionEditor";
import { useT } from "../shared/language/useT";

/** Title and text of a page, and where it goes on. */
export const PageSettings = ({
  definition,
  page,
  onChange,
}: {
  definition: QuestionnaireDefinition;
  page: FormPage;
  onChange: (definition: QuestionnaireDefinition) => void;
}) => {
  const t = useT();
  const change = (patch: Partial<FormPage>) =>
    onChange(changePage(definition, page.key, patch));
  const { pages } = definition;
  const index = pages.findIndex(({ key }) => key === page.key);
  const next = pages[index + 1];
  const nextName = next ? t(pageName(next, index + 1)) : t("Absenden");
  const targets = Object.fromEntries([
    ...pages
      .map((entry, at) => [entry.key, t(pageName(entry, at))] as const)
      .filter(([key]) => key !== page.key),
    [PAGE_END, t("Ende: gleich absenden")],
  ]);
  const { jumps } = page;
  const changeJump = (at: number, patch: Partial<PageJump>) =>
    change({
      jumps: jumps.map((jump, place) =>
        place === at ? { ...jump, ...patch } : jump
      ),
    });

  return (
    <div className="flex flex-col gap-4 border-t border-gray-200 p-3 sm:p-4">
      <TextField
        label={t("Titel der Seite")}
        value={page.title}
        maxLength={FORM_LIMITS.title}
        onChange={(title) => change({ title })}
      />
      <TextField
        label={t("Text darunter (freiwillig)")}
        value={page.text}
        maxLength={FORM_LIMITS.text}
        rows={2}
        onChange={(text) => change({ text })}
      />
      <div className="text-sm text-gray-900">
        <p className="mb-2">
          {t(
            `Danach kommt ${nextName}${jumps.length > 0 ? ", außer es trifft davor etwas zu:" : ""}`
          )}
        </p>
        <ol className="flex flex-col gap-3">
          {jumps.map((jump, at) => (
            <li
              // Jumps have no key; their order is what counts.
              key={at}
              className="rounded-lg border border-gray-200 bg-gray-50 p-3"
            >
              <div className="flex items-start gap-2">
                <SelectField
                  className="flex-1"
                  label={t("Weiter zu")}
                  value={jump.to}
                  empty={t(targets[jump.to] ? undefined : "Seite wählen")}
                  options={targets}
                  onChange={(to) => changeJump(at, { to })}
                />
                <button
                  type="button"
                  onClick={() =>
                    change({ jumps: jumps.filter((_, place) => place !== at) })
                  }
                  className={buttonClasses("quiet", "mt-6 px-2.5")}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">{t("„Weiter zu“ entfernen")}</span>
                </button>
              </div>
              <p className="mb-1 mt-3">{t(jump.if ? "wenn …" : "immer")}</p>
              <ConditionEditor
                value={jump.if}
                questions={questionsBefore(definition, { page: page.key })}
                add={t("Nur, wenn …")}
                onChange={(condition) => changeJump(at, { if: condition })}
              />
            </li>
          ))}
        </ol>
        {jumps.length < FORM_LIMITS.jumps && (
          <ActionButton
            variant="flush"
            icon={Plus}
            className="mt-2"
            onClick={() =>
              change({
                jumps: [
                  ...jumps,
                  { if: null, to: pages[index + 2]?.key ?? PAGE_END },
                ],
              })
            }
          >
            {t("Auf eine andere Seite weiterleiten")}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

export default PageSettings;

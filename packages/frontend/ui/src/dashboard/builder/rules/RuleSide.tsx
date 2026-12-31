import {
  useGetRuleRunsQuery,
  useTryRuleMutation,
} from "@com.synergy/frontend-backend-dashboard/api/builder";
import {
  type Rule,
  ruleWords,
  whenErrors,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { dayOf } from "../../offers/offerDisplay";
import { buttonClasses } from "../../shared/page/classes";
import type { RuleChoices } from "./useRuleNames";
import { useT } from "../../shared/language/useT";

const STATES = {
  running: "läuft",
  done: "erledigt",
  failed: "nicht ganz geklappt",
  held: "zurückgehalten",
} as const;

const Runs = ({ ruleId }: { ruleId: string }) => {
  const t = useT();
  const { data, isLoading, isError, refetch } = useGetRuleRunsQuery(ruleId);
  if (isLoading) {
    return <p className="text-sm text-gray-600">{t("Wird geladen …")}</p>;
  }
  if (isError) {
    return (
      <p role="alert" className="text-sm text-gray-700">
        {t("Nicht geladen.")}{" "}
        <button
          type="button"
          onClick={() => void refetch()}
          className="font-medium text-cyan-700 underline"
        >
          {t("Noch einmal versuchen")}
        </button>
      </p>
    );
  }
  const runs = data?.data ?? [];
  if (!runs.length) {
    return (
      <p className="text-sm text-gray-600">
        {t("Die Regel ist noch nicht gelaufen.")}
      </p>
    );
  }
  return (
    <ul className="max-h-80 space-y-3 overflow-y-auto text-sm">
      {runs.map((run) => (
        <li key={run._id}>
          <p className="text-gray-900">
            {dayOf(run.at)}
            {run.project && ` · ${run.project}`}
          </p>
          <p
            className={
              run.state === "done" || run.state === "running"
                ? "text-gray-600"
                : "text-red-700"
            }
          >
            {t(run.note) ||
              run.results.map(({ text }) => t(text)).join(" ") ||
              t(STATES[run.state])}
          </p>
        </li>
      ))}
    </ul>
  );
};

/** Next to a rule: its sentence, a try, and what it has done. */
export const RuleSide = ({
  rule,
  choices,
  isStored,
}: {
  rule: Rule;
  choices: RuleChoices;
  isStored: boolean;
}) => {
  const t = useT();
  const [tryOut, { data, isLoading, error, reset }] = useTryRuleMutation();
  const isUnfinished = Object.keys(whenErrors(rule)).length > 0;
  const result = data?.data;
  return (
    <div className="space-y-5">
      <p className="text-base text-gray-900">
        {ruleWords(rule, choices.names, t)}
      </p>
      <div>
        <button
          type="button"
          disabled={isLoading || isUnfinished}
          onClick={() => {
            reset();
            void tryOut({ rule });
          }}
          className={buttonClasses("secondary")}
        >
          {t(isLoading ? "Wird gezählt …" : "Ausprobieren")}
        </button>
        <div role="status" className="mt-2 text-sm text-gray-700">
          {isUnfinished ? (
            t("Zuerst „Wenn“ und „Nur wenn“ fertig ausfüllen.")
          ) : error ? (
            <span className="text-red-700">
              {t("Das hat nicht geklappt. Bitte gleich noch einmal versuchen.")}
            </span>
          ) : result ? (
            <>
              <p className="font-medium text-gray-900">
                {t(
                  `Hätte in den letzten ${result.days} Tagen ${result.count}-mal ausgelöst${result.isCut ? ", mindestens" : ""}.`
                )}
              </p>
              <ul className="mt-1">
                {result.examples.map(({ project, day }, index) => (
                  <li key={index}>
                    {formatDay(day)}
                    {project && ` · ${project}`}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-gray-600">
                {t("Gezählt mit den Projekten, wie sie heute sind.")}
              </p>
            </>
          ) : (
            t("Zählt nur. Es wird nichts gesendet und nichts geändert.")
          )}
        </div>
      </div>
      {isStored && (
        <div>
          <p className="mb-2 text-sm font-medium text-gray-900">
            {t("Bisher ausgelöst")}
          </p>
          <Runs ruleId={rule.id} />
        </div>
      )}
    </div>
  );
};

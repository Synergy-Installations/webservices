import {
  EMPTY_ACTIONS,
  WITHOUT_PROJECT,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  type Block,
  EMPTY_EXTRA_ACTIONS,
  type ExtraAction,
  isExtraAction,
  PROCESS_ACTION_KINDS,
  PROCESS_LIMITS,
  type ProcessAction,
  type ProcessActionKind,
  WEBHOOK_FIELDS,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import { blockNeeds } from "@com.synergy/frontend-backend-dashboard/processes/needs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { REQUEST_LIMITS } from "@com.synergy/frontend-backend-dashboard/requests/request";
import { ActionInputs, WithoutAsking } from "../../builder/rules/ActionsEditor";
import { PlaceholderButtons } from "../../builder/rules/RuleInputs";
import { CheckField, SelectField, TextField } from "../../offers/fields";
import { useT } from "../../shared/language/useT";
import type { ProcessChoices } from "../useProcessChoices";
import { ASK_TEXT, DaysField, type FormProps, Part } from "./fields";
import { HookBox } from "./HookBox";

type ActionBlock = Extract<Block, { kind: "action" }>;
type Placeholders = readonly (readonly [string, string])[];

const emptyAction = (kind: ProcessActionKind): ProcessAction =>
  ({ ...EMPTY_ACTIONS, ...EMPTY_EXTRA_ACTIONS })[kind];

const ExtraInputs = ({
  action,
  choices,
  placeholders,
  ownId,
  onChange,
}: {
  action: ExtraAction;
  choices: ProcessChoices;
  placeholders: Placeholders;
  ownId: string;
  onChange: (action: ExtraAction) => void;
}) => {
  const t = useT();
  const untilDays = t("Tage (0: ohne Frist)");
  switch (action.kind) {
    case "requestMissing":
      return (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            {t(
              "Alles, was die Leistungen des Projekts verlangen und was noch niemand geschickt hat. Was schon angefordert ist, wird nicht noch einmal angefordert."
            )}
          </p>
          <SelectField
            label={t("Von wem?")}
            value={action.to}
            options={{
              customer: t("vom Kunden"),
              crew: t("vom Montageteam"),
            }}
            onChange={(to) =>
              onChange({
                ...action,
                to: to === "crew" ? "crew" : "customer",
                confirmed: false,
              })
            }
          />
          <DaysField
            label={t("Zeit zum Abgeben")}
            unit={untilDays}
            value={action.days}
            max={PROCESS_LIMITS.days}
            onChange={(days) => onChange({ ...action, days })}
          />
          {action.to === "customer" && (
            <WithoutAsking
              text={ASK_TEXT}
              isConfirmed={action.confirmed}
              onConfirm={(confirmed) => onChange({ ...action, confirmed })}
            />
          )}
        </div>
      );
    case "askDay":
      return (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            {t(
              "Der Kunde wählt aus freien Tagen im Montagekalender. Gibt es keine, hält der Ablauf an und meldet sich beim Büro."
            )}
          </p>
          <TextField
            label={t("Frage an den Kunden")}
            value={action.title}
            maxLength={REQUEST_LIMITS.title}
            onChange={(title) => onChange({ ...action, title })}
          />
          <TextField
            label={t("Hinweis (freiwillig)")}
            rows={2}
            value={action.hint}
            maxLength={REQUEST_LIMITS.hint}
            onChange={(hint) => onChange({ ...action, hint })}
          />
          <DaysField
            label={t("So viele Tage zur Auswahl")}
            unit=""
            value={action.count}
            min={1}
            max={REQUEST_LIMITS.days}
            onChange={(count) => onChange({ ...action, count })}
          />
          <DaysField
            label={t("Frühestens in")}
            unit={t("Tagen")}
            value={action.from}
            max={PROCESS_LIMITS.days}
            onChange={(from) => onChange({ ...action, from })}
          />
          <DaysField
            label={t("Zeit zum Antworten")}
            unit={untilDays}
            value={action.days}
            max={PROCESS_LIMITS.days}
            onChange={(days) => onChange({ ...action, days })}
          />
          <CheckField
            label={t("Der gewählte Tag wird gleich reserviert")}
            help={t("Das Büro bestätigt den Termin danach wie gewohnt.")}
            checked={action.reserves}
            onChange={(reserves) => onChange({ ...action, reserves })}
          />
          <WithoutAsking
            text={ASK_TEXT}
            isConfirmed={action.confirmed}
            onConfirm={(confirmed) => onChange({ ...action, confirmed })}
          />
        </div>
      );
    case "offerDraft":
      return (
        <p className="text-sm text-gray-600">
          {t(
            "Mit dem, was aus der Anfrage bekannt ist. Gibt es schon ein Angebot, entsteht kein zweites. Geprüft, freigegeben und gesendet wird es immer vom Büro."
          )}
        </p>
      );
    case "taskFor":
      return (
        <div className="space-y-3">
          <TextField
            label={t("Was ist zu tun?")}
            value={action.title}
            maxLength={PROCESS_LIMITS.text}
            onChange={(title) => onChange({ ...action, title })}
          />
          <PlaceholderButtons
            more={placeholders}
            onInsert={(tag) =>
              onChange({ ...action, title: action.title + tag })
            }
          />
          <TextField
            label={t("Notiz (freiwillig)")}
            rows={3}
            value={action.note}
            maxLength={PROCESS_LIMITS.note}
            onChange={(note) => onChange({ ...action, note })}
          />
          <SelectField
            label={t("Für wen?")}
            value={action.personId}
            empty={t("Für das Büro")}
            options={Object.fromEntries(
              choices.people.map(({ id, name }) => [id, name])
            )}
            onChange={(personId) => onChange({ ...action, personId })}
          />
          <DaysField
            label={t("Fällig nach")}
            unit={untilDays}
            value={action.days}
            max={PROCESS_LIMITS.days}
            onChange={(days) => onChange({ ...action, days })}
          />
        </div>
      );
    case "setStep":
      return (
        <>
          <TextField
            label={t("Schritt")}
            help={t(
              "So, wie er im Projekt heißt. Der Kunde bekommt davon keine E-Mail."
            )}
            value={action.title}
            maxLength={300}
            onChange={(title) => onChange({ ...action, title })}
          />
          {choices.stepTitles.length > 0 && (
            <SelectField
              className="mt-3"
              label={t("Aus den Vorlagen übernehmen")}
              value=""
              empty={t("Schritt wählen …")}
              options={Object.fromEntries(
                choices.stepTitles.map((title) => [title, title])
              )}
              onChange={(title) => title && onChange({ ...action, title })}
            />
          )}
        </>
      );
    case "startProcess":
      return (
        <SelectField
          label={t("Welcher Ablauf?")}
          help={t("Er läuft daneben weiter. Dieser wartet nicht auf ihn.")}
          value={action.processId}
          empty={t("Bitte wählen …")}
          options={Object.fromEntries(
            choices.processes
              .filter(({ id }) => id !== ownId)
              .map(({ id, name }) => [id, name || t("Ohne Namen")])
          )}
          onChange={(processId) => onChange({ ...action, processId })}
        />
      );
    case "webhook": {
      const toggle = (field: string, isOn: boolean) =>
        onChange({
          ...action,
          fields: isOn
            ? [...action.fields, field]
            : action.fields.filter((other) => other !== field),
        });
      return (
        <div className="space-y-3">
          <TextField
            label={t("Adresse des anderen Programms")}
            placeholder="https://"
            value={action.url}
            maxLength={PROCESS_LIMITS.url}
            onChange={(url) => onChange({ ...action, url: url.trim() })}
          />
          <div role="group" aria-label={t("Das geht mit")}>
            <p className="text-sm font-medium text-gray-900">
              {t("Das geht mit")}
            </p>
            <p className="text-sm text-gray-600">
              {t(
                "Die Kennungen von Ablauf und Projekt immer, alles andere nur mit Haken."
              )}
            </p>
            {[
              ...Object.entries(WEBHOOK_FIELDS).map(
                ([key, label]) => [key, t(label)] as const
              ),
              ...choices.fields
                .filter(({ type }) => type !== "file")
                .map(({ id, label }) => [`field:${id}`, label] as const),
            ].map(([key, label]) => (
              <CheckField
                key={key}
                label={label}
                checked={action.fields.includes(key)}
                onChange={(isOn) => toggle(key, isOn)}
              />
            ))}
          </div>
          <Part title={t("Schlüssel für das andere Programm")}>
            <p className="mb-2 text-sm text-gray-600">
              {t(
                "Damit prüft es, dass die Nachricht von Ihnen kommt. Er gilt für alle Abläufe der Firma."
              )}
            </p>
            <HookBox place={{ kind: "out" }} />
          </Part>
        </div>
      );
    }
  }
};

/** „Etwas tun“: what, and everything it needs for it. */
export const ActionForm = ({
  block,
  choices,
  hasProject,
  placeholders,
  processId,
  onChange,
}: FormProps<ActionBlock> & {
  hasProject: boolean;
  placeholders: Placeholders;
  processId: string;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { action } = block;
  const kinds = (Object.keys(PROCESS_ACTION_KINDS) as ProcessActionKind[])
    .filter(
      (kind) =>
        kind === action.kind ||
        ((hasProject ||
          kind === "webhook" ||
          (WITHOUT_PROJECT as readonly string[]).includes(kind)) &&
          blockNeeds({
            id: block.id,
            kind: "action",
            action: emptyAction(kind),
          }).every(isOn))
    )
    .map((kind) => [kind, t(PROCESS_ACTION_KINDS[kind])] as const);
  return (
    <div className="space-y-4">
      <SelectField
        label={t("Was soll passieren?")}
        value={action.kind}
        options={Object.fromEntries(kinds)}
        onChange={(kind) =>
          onChange({ ...block, action: emptyAction(kind as ProcessActionKind) })
        }
      />
      {isExtraAction(action) ? (
        <ExtraInputs
          key={action.kind}
          action={action}
          choices={choices}
          placeholders={placeholders}
          ownId={processId}
          onChange={(next) => onChange({ ...block, action: next })}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-900">
          <ActionInputs
            action={action}
            choices={choices}
            isForCompany={!hasProject}
            placeholders={placeholders}
            askText={ASK_TEXT}
            onChange={(next) => onChange({ ...block, action: next })}
          />
        </div>
      )}
    </div>
  );
};

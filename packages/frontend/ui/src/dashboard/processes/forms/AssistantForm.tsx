import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import {
  type AssistantBlock,
  PROCESS_LIMITS,
  type PreparedMessage,
  reachesCustomers,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import {
  PROCESS_RIGHT_HELP,
  PROCESS_RIGHT_KEYS,
  PROCESS_RIGHTS,
  type ProcessRight,
} from "@com.synergy/frontend-backend-dashboard/processes/rights";
import { RULE_LIMITS } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import { Plus, X } from "lucide-react";
import { WithoutAsking } from "../../builder/rules/ActionsEditor";
import { PlaceholderButtons } from "../../builder/rules/RuleInputs";
import {
  CheckField,
  Choice,
  SelectField,
  TextField,
} from "../../offers/fields";
import { buttonClasses, focusRing } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";
import { ASK_TEXT, DaysField, type FormProps, Part } from "./fields";

const RESULTS = {
  text: "ein kurzer Text",
  choice: "eine Antwort zur Auswahl",
} as const;

const MessageFields = ({
  message,
  onChange,
  onRemove,
}: {
  message: PreparedMessage;
  onChange: (message: PreparedMessage) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  return (
    <li className="space-y-2 rounded-lg border border-gray-200 p-3">
      <SelectField
        label={t("An wen")}
        value={message.to}
        options={{ customer: t("an den Kunden"), crew: t("ans Montageteam") }}
        onChange={(to) =>
          onChange({ ...message, to: to === "crew" ? "crew" : "customer" })
        }
      />
      <TextField
        label={t("Betreff")}
        value={message.subject}
        maxLength={RULE_LIMITS.subject}
        onChange={(subject) => onChange({ ...message, subject })}
      />
      <TextField
        label={t("Text")}
        rows={5}
        value={message.body}
        maxLength={RULE_LIMITS.body}
        onChange={(body) => onChange({ ...message, body })}
      />
      <PlaceholderButtons
        onInsert={(tag) => onChange({ ...message, body: message.body + tag })}
      />
      <button
        type="button"
        onClick={onRemove}
        className={buttonClasses("flush", "!text-red-700")}
      >
        {t("Nachricht entfernen")}
      </button>
    </li>
  );
};

/** „Assistent“: what to do, what it may do for it, and what comes out. */
export const AssistantForm = ({
  block,
  onChange,
}: Omit<FormProps<AssistantBlock>, "choices">) => {
  const t = useT();
  const { allowed, messages, options } = block;
  /** Another right or text that reaches customers needs a new yes. */
  const change = (part: Partial<AssistantBlock>) =>
    onChange({
      ...block,
      ...part,
      ...("allowed" in part || "messages" in part ? { confirmed: false } : {}),
    });
  const allow = (right: ProcessRight, isAllowed: boolean) =>
    change({
      allowed: PROCESS_RIGHT_KEYS.filter((key) =>
        key === right ? isAllowed : allowed.includes(key)
      ),
      ...(right === "messages" && isAllowed && !messages.length
        ? {
            messages: [
              { id: newKey("n"), to: "customer", subject: "", body: "" },
            ],
          }
        : {}),
    });
  return (
    <div className="space-y-5">
      <TextField
        label={t("Was soll der Assistent tun?")}
        placeholder={t(
          "z. B. Sieh dir die Fotos an. Ist der Zählerkasten gut zu erkennen? Wenn nicht, lege eine Aufgabe an."
        )}
        help={t(
          "In einfachen Worten, wie zu einem neuen Mitarbeiter. Er kennt nur dieses Projekt. Jeder Durchgang kostet ein wenig."
        )}
        rows={5}
        value={block.instruction}
        maxLength={PROCESS_LIMITS.instruction}
        onChange={(instruction) => change({ instruction })}
      />
      <Part title={t("Das darf er von selbst")}>
        {PROCESS_RIGHT_KEYS.map((right) => (
          <CheckField
            key={right}
            label={t(PROCESS_RIGHTS[right])}
            help={t(PROCESS_RIGHT_HELP[right])}
            checked={allowed.includes(right)}
            onChange={(isAllowed) => allow(right, isAllowed)}
          />
        ))}
        <p className="mt-1 text-sm text-gray-600">
          {t(
            "Alles andere legt er dem Büro als Vorschlag vor. Freigeben, löschen, Rechte ändern, Geld, Bankdaten und Unterschriften gehen nie."
          )}
        </p>
      </Part>
      {allowed.includes("messages") && (
        <Part title={t("Vorbereitete Nachrichten")}>
          <p className="mb-2 text-sm text-gray-600">
            {t(
              "Er wählt aus, ändert aber kein Wort. Sie gehen nur an Beteiligte dieses Projekts."
            )}
          </p>
          <ul className="space-y-3">
            {messages.map((message) => (
              <MessageFields
                key={message.id}
                message={message}
                onChange={(next) =>
                  change({
                    messages: messages.map((old) =>
                      old === message ? next : old
                    ),
                  })
                }
                onRemove={() =>
                  change({
                    messages: messages.filter((old) => old !== message),
                  })
                }
              />
            ))}
          </ul>
          {messages.length < PROCESS_LIMITS.messages && (
            <button
              type="button"
              onClick={() =>
                change({
                  messages: [
                    ...messages,
                    { id: newKey("n"), to: "customer", subject: "", body: "" },
                  ],
                })
              }
              className={buttonClasses("secondary", "mt-3")}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("Weitere Nachricht")}
            </button>
          )}
        </Part>
      )}
      {reachesCustomers(block) && (
        <WithoutAsking
          text={ASK_TEXT}
          isConfirmed={block.confirmed}
          onConfirm={(confirmed) => onChange({ ...block, confirmed })}
        />
      )}
      <Part title={t("Was soll herauskommen?")}>
        <Choice
          label={t("Was soll herauskommen?")}
          options={{ text: t(RESULTS.text), choice: t(RESULTS.choice) }}
          value={block.result}
          onChange={(result) =>
            change({
              result,
              options:
                result === "choice" && options.length < 2
                  ? [...options, "", ""].slice(0, 2)
                  : options,
            })
          }
        />
        {block.result === "choice" ? (
          <div className="mt-3 space-y-2">
            <p className="text-sm text-gray-600">
              {t(
                "Danach können Sie mit „Je nachdem“ für jede Antwort einen eigenen Weg einfügen."
              )}
            </p>
            {options.map((option, index) => (
              <div key={index} className="flex items-center gap-1">
                <TextField
                  className="flex-1"
                  hideLabel
                  label={t(`Antwort ${index + 1}`)}
                  placeholder={t(`Antwort ${index + 1}`)}
                  value={option}
                  maxLength={PROCESS_LIMITS.option}
                  onChange={(next) =>
                    change({
                      options: options.map((old, at) =>
                        at === index ? next : old
                      ),
                    })
                  }
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    aria-label={t(`Antwort ${index + 1} entfernen`)}
                    onClick={() =>
                      change({
                        options: options.filter((_, at) => at !== index),
                      })
                    }
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
            {options.length < PROCESS_LIMITS.options && (
              <button
                type="button"
                onClick={() => change({ options: [...options, ""] })}
                className={buttonClasses("secondary")}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("Weitere Antwort")}
              </button>
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-gray-600">
            {t(
              "Der Text steht im Protokoll. In Texten an das Büro setzen Sie ihn mit dem Platzhalter „Ergebnis des Assistenten“ ein."
            )}
          </p>
        )}
      </Part>
      <DaysField
        label={t("Seine Vorschläge gelten")}
        unit={t("Tage, dann geht es ohne sie weiter.")}
        value={block.days}
        min={1}
        max={PROCESS_LIMITS.days}
        onChange={(days) => change({ days })}
      />
    </div>
  );
};

import {
  type Block,
  PROCESS_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import { PlaceholderButtons } from "../../builder/rules/RuleInputs";
import { SelectField, TextField } from "../../offers/fields";
import { useT } from "../../shared/language/useT";
import { DaysField, type FormProps } from "./fields";

type ApprovalBlock = Extract<Block, { kind: "approval" }>;

/** „Um Zustimmung fragen“: what, whom and how long. */
export const ApprovalForm = ({
  block,
  choices,
  placeholders,
  onChange,
}: FormProps<ApprovalBlock> & {
  placeholders: readonly (readonly [string, string])[];
}) => {
  const t = useT();
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <TextField
          label={t("Worum geht es?")}
          placeholder={t("z. B. Ist das Angebot fertig und gesendet?")}
          rows={2}
          value={block.text}
          maxLength={PROCESS_LIMITS.text}
          onChange={(text) => onChange({ ...block, text })}
        />
        <PlaceholderButtons
          more={placeholders}
          onInsert={(tag) => onChange({ ...block, text: block.text + tag })}
        />
      </div>
      <SelectField
        label={t("Wer entscheidet?")}
        value={block.to}
        options={{
          office: t("jemand aus dem Büro"),
          person: t("eine bestimmte Person"),
        }}
        onChange={(to) =>
          onChange({
            ...block,
            to: to === "person" ? "person" : "office",
            personId: "",
          })
        }
      />
      {block.to === "person" && (
        <SelectField
          label={t("Person")}
          help={t("Administratoren können immer auch entscheiden.")}
          value={block.personId}
          empty={t("Person wählen")}
          options={Object.fromEntries(
            choices.people.map(({ id, name }) => [id, name])
          )}
          onChange={(personId) => onChange({ ...block, personId })}
        />
      )}
      <DaysField
        label={t("Ohne Antwort gilt es nach")}
        unit={t("Tagen als Nein.")}
        value={block.days}
        min={1}
        max={PROCESS_LIMITS.days}
        onChange={(days) => onChange({ ...block, days })}
      />
      <p className="text-sm text-gray-600">
        {t(
          "Bei Ja geht es weiter. Bei Nein passiert nur, was Sie in der Ansicht darunter einfügen, danach ist der Ablauf zu Ende."
        )}
      </p>
    </div>
  );
};

import { ASSISTANT_TEXT_MAX } from "@com.synergy/frontend-backend-dashboard/builder/assistantText";
import { TextArea } from "../orders/Field";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { Card } from "../shared/page/Card";
import { useSetupDraft } from "./useSetupDraft";
import { useT } from "../shared/language/useT";

/** What the assistant should know about the company; one text. */
export const AssistantKnowledge = () => {
  const t = useT();
  const draft = useSetupDraft("assistant");
  const { value } = draft;
  return (
    <Card
      title={t("Was der Assistent über unsere Firma wissen soll")}
      className="mb-6"
    >
      {!value ? (
        <SettingsLoading query={draft.query} />
      ) : (
        <>
          <TextArea
            label={t("Text")}
            rows={8}
            value={value.text}
            maxLength={ASSISTANT_TEXT_MAX}
            placeholder={t(
              "Zum Beispiel: was Sie anbieten, wo Sie arbeiten, wie Sie Kunden ansprechen."
            )}
            hint={t(
              draft.errors.text ??
                `${value.text.length.toLocaleString("de-AT")} von ${ASSISTANT_TEXT_MAX.toLocaleString("de-AT")} Zeichen. Bitte keine Passwörter und keine Angaben über einzelne Personen.`
            )}
            onChange={(text) => draft.change({ text })}
          />
          <p className="mt-2 text-sm text-gray-600">
            {t(
              "Der Assistent von Büro und Montageteam nutzt den Text für seine Antworten. Kunden und andere Firmen bekommen ihn nicht."
            )}
          </p>
          <SaveRow {...draft.row} />
        </>
      )}
    </Card>
  );
};

export default AssistantKnowledge;

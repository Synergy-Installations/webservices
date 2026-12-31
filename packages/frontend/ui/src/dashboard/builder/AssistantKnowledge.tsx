import { ASSISTANT_TEXT_MAX } from "@com.synergy/frontend-backend-dashboard/builder/assistantText";
import { TextArea } from "../orders/Field";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { Card } from "../shared/page/Card";
import { useSetupDraft } from "./useSetupDraft";

/** What the assistant should know about the company; one text. */
export const AssistantKnowledge = () => {
  const draft = useSetupDraft("assistant");
  const { value } = draft;
  return (
    <Card
      title="Was der Assistent über unsere Firma wissen soll"
      className="mb-6"
    >
      {!value ? (
        <SettingsLoading query={draft.query} />
      ) : (
        <>
          <TextArea
            label="Text"
            rows={8}
            value={value.text}
            maxLength={ASSISTANT_TEXT_MAX}
            placeholder="Zum Beispiel: was Sie anbieten, wo Sie arbeiten, wie Sie Kunden ansprechen."
            hint={
              draft.errors.text ??
              `${value.text.length.toLocaleString("de-AT")} von ${ASSISTANT_TEXT_MAX.toLocaleString("de-AT")} Zeichen. Bitte keine Passwörter und keine Angaben über einzelne Personen.`
            }
            onChange={(text) => draft.change({ text })}
          />
          <p className="mt-2 text-sm text-gray-600">
            Der Text wird gespeichert. Der Assistent liest ihn, sobald es ihn in
            Ihrem Dashboard gibt.
          </p>
          <SaveRow {...draft.row} />
        </>
      )}
    </Card>
  );
};

export default AssistantKnowledge;

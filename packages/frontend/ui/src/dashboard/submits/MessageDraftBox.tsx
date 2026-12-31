"use client";
import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useReadMessageDraftMutation } from "@com.synergy/frontend-backend-dashboard/submitApi";
import {
  MessageDraft,
  parseMessageInput,
} from "@com.synergy/frontend-backend-dashboard/messageDraft";
import {
  filledFormNotes,
  fillForm,
  messageDraftErrorText,
  NewSubmitFormState,
} from "./messageDraftForm";
import { useT } from "../shared/language/useT";

export interface MessageDraftBoxProps {
  form: NewSubmitFormState;
  onFill: (form: NewSubmitFormState) => void;
}

/**
 * „Nachricht einfügen“ on top of „Neue Anfrage“: Claude reads a pasted
 * WhatsApp message or e-mail and fills in the form. Saves nothing; the
 * office checks the fields and presses „Anlegen“. If it fails, the form
 * works as before.
 */
export const MessageDraftBox = ({ form, onFill }: MessageDraftBoxProps) => {
  const t = useT();
  const [readMessageDraft, { isLoading }] = useReadMessageDraftMutation();
  const [message, setMessage] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const lastDraft = useRef<MessageDraft | null>(null);
  // The office may type on while Claude reads: fill the form as it is then.
  const latestForm = useRef(form);
  latestForm.current = form;

  const fill = async () => {
    setNotes([]);
    setError(null);
    const input = parseMessageInput({ text: message });
    if ("error" in input) {
      setError(input.error);
      return;
    }
    const result = await readMessageDraft(input);
    if ("error" in result) {
      setError(messageDraftErrorText(result.error));
      return;
    }
    const draft = result.data.data;
    const filled = fillForm(latestForm.current, draft, lastDraft.current);
    lastDraft.current = draft;
    onFill(filled.form);
    setNotes(filledFormNotes(filled, input.text, t));
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-synergy-light-blue/10 p-3">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-gray-700">
          {t("Nachricht einfügen")}{" "}
          <span className="font-normal text-gray-500">{t("(optional)")}</span>
        </span>
        <textarea
          rows={4}
          autoFocus
          placeholder={t(
            "Text aus WhatsApp oder einer E-Mail, auch mehrere Nachrichten untereinander"
          )}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          className="w-full rounded-lg border border-synergy-light-grey bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-synergy-light-blue focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30"
        />
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <button
          type="button"
          onClick={fill}
          disabled={isLoading || !message.trim()}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start rounded-lg border border-synergy-light-grey bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-synergy-light-blue/30 disabled:cursor-not-allowed disabled:opacity-60 sm:self-auto"
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t(isLoading ? "Claude liest …" : "Formular ausfüllen")}
        </button>
        <span className="text-xs text-gray-500">
          {t(
            "Dafür geht der Text an Claude (Anthropic, USA). Im Dashboard wird er nicht gespeichert."
          )}
        </span>
      </div>
      {notes.length > 0 && (
        <div role="status" className="text-sm text-gray-700">
          {notes.map((note) => (
            <p key={note}>{t(note)}</p>
          ))}
        </div>
      )}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {t(error)}
        </p>
      )}
    </div>
  );
};

export default MessageDraftBox;

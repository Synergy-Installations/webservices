"use client";

import { useSendTestMailMutation } from "@com.synergy/frontend-backend-dashboard/api/builder";
import { previewMail } from "@com.synergy/frontend-backend-dashboard/builder/textSamples";
import {
  placeholdersOf,
  sampleValues,
  standardWords,
  TEXT_GROUPS,
  TEXT_KEYS,
  TEXT_LIMITS,
  textDefinition,
  textErrors,
  type TextGroup,
  type TextKey,
  type TextWords,
  wordsOf,
} from "@com.synergy/frontend-backend-dashboard/builder/texts";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { Lock } from "lucide-react";
import { useRef, useState } from "react";
import { AskFirst } from "../calendar/AskFirst";
import { bookingProblem } from "../calendar/bookingTexts";
import { Field } from "../orders/Field";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { buttonClasses, focusRing, inputClasses } from "../shared/page/classes";
import { PaperPreview } from "./PaperPreview";
import { useSetupDraft } from "./useSetupDraft";
import { WithPreview } from "./WithPreview";
import { useT } from "../shared/language/useT";

const GROUPS = Object.keys(TEXT_GROUPS) as TextGroup[];

const placeOnPaper = (key: TextKey) =>
  key.endsWith("Footnote")
    ? "foot"
    : key.endsWith("Closing")
      ? "bottom"
      : "top";

/** „Texte“: what is written in mails and on papers. */
export const TextsEditor = () => {
  const t = useT();
  const draft = useSetupDraft("texts");
  const { me } = useAccess();
  const [key, setKey] = useState<TextKey>("offer");
  const [sendTest, test] = useSendTestMailMutation();
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  /** Where a placeholder goes: the field one wrote in last. */
  const [field, setField] = useState<keyof TextWords>("body");
  const { value } = draft;
  if (!value || !me) return <SettingsLoading query={draft.query} />;

  const definition = textDefinition(key);
  const words = wordsOf(value, key);
  const standard = standardWords(key);
  const isOwn =
    words.subject !== standard.subject || words.body !== standard.body;
  const isMail = definition.subject !== null;
  const errors = textErrors(key, {
    subject: words.subject.trim(),
    body: words.body.trim(),
  });
  const errorOf = (name: keyof TextWords) =>
    errors[name] ?? draft.errors[`${key}.${name}`];

  const change = (part: Partial<TextWords>) => {
    test.reset();
    draft.change({
      texts: { ...value.texts, [key]: { ...words, ...part } },
    });
  };
  const insert = (name: string) => {
    const target = isMail && field === "subject" ? "subject" : "body";
    const input = target === "subject" ? subjectRef.current : bodyRef.current;
    const text = words[target];
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? start;
    const tag = `{{${name}}}`;
    change({ [target]: text.slice(0, start) + tag + text.slice(end) });
    // After React has written the text.
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + tag.length, start + tag.length);
    });
  };

  const common = { ...sampleValues(key), "firma.name": me.company.name };
  const mail = isMail ? previewMail(key, words, common) : null;

  return (
    <>
      <Field label={t("Welcher Text?")} className="mb-4">
        <select
          value={key}
          onChange={(event) => {
            setKey(event.target.value as TextKey);
            setField("body");
            test.reset();
          }}
          className={inputClasses}
        >
          {GROUPS.map((group) => (
            <optgroup key={group} label={t(TEXT_GROUPS[group])}>
              {TEXT_KEYS.filter(
                (other) => textDefinition(other).group === group
              ).map((other) => (
                <option key={other} value={other}>
                  {t(textDefinition(other).name)}
                  {t(value.texts[other] ? " (eigener Text)" : "")}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <WithPreview
        preview={
          mail ? (
            <>
              <p className="mb-2 break-words text-sm">
                <span className="text-gray-600">{t("Betreff:")} </span>
                <span className="font-medium text-gray-900">
                  {mail.subject}
                </span>
              </p>
              {/* No scripts, no links into this page. */}
              <iframe
                title={t("Vorschau der E-Mail")}
                sandbox=""
                srcDoc={mail.html}
                className="h-[28rem] w-full rounded border border-gray-200 bg-white"
              />
            </>
          ) : (
            <PaperPreview
              company={me.company.name}
              title={definition.name.split(":")[0]}
              body={words.body}
              values={common}
              place={placeOnPaper(key)}
              around={t(definition.always)}
            />
          )
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">{t(definition.when)}</p>
          {isMail && (
            <Field label={t("Betreff")} hint={t(errorOf("subject"))}>
              <input
                ref={subjectRef}
                type="text"
                value={words.subject}
                maxLength={TEXT_LIMITS.subject}
                aria-invalid={!!errorOf("subject")}
                onFocus={() => setField("subject")}
                onChange={(event) => change({ subject: event.target.value })}
                className={inputClasses}
              />
            </Field>
          )}
          <Field
            label={t("Text")}
            hint={t(
              errorOf("body") ??
                "Leere Zeile: neuer Absatz. Mit - am Anfang: Liste. **Fett** mit zwei Sternen."
            )}
          >
            <textarea
              ref={bodyRef}
              rows={10}
              value={words.body}
              maxLength={TEXT_LIMITS.body}
              aria-invalid={!!errorOf("body")}
              onFocus={() => setField("body")}
              onChange={(event) => change({ body: event.target.value })}
              className={inputClasses}
            />
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium text-gray-900">
              {t("Einfügen")}
            </p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(placeholdersOf(key)).map(([name, { label }]) => (
                <button
                  key={name}
                  type="button"
                  title={`{{${name}}}`}
                  onClick={() => insert(name)}
                  className={`min-h-[36px] rounded-full border border-gray-300 bg-white px-3 text-sm text-gray-800 hover:border-gray-400 ${focusRing}`}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <p className="flex gap-2 rounded-lg bg-gray-100 p-3 text-sm text-gray-700">
            <Lock className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
            <span>{t(`Steht immer dabei: ${definition.always}.`)}</span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {isMail && (
              <button
                type="button"
                disabled={test.isLoading || Object.keys(errors).length > 0}
                onClick={() => void sendTest({ key, ...words })}
                className={buttonClasses("quiet")}
              >
                {t(test.isLoading ? "Wird gesendet …" : "Testmail an mich")}
              </button>
            )}
            {isOwn && (
              <AskFirst
                className={buttonClasses("quiet")}
                question={t("Ihren Text verwerfen?")}
                yes={t("Ja, auf Standard zurücksetzen")}
                onYes={() => change(standard)}
              >
                {t("Auf Standard zurücksetzen")}
              </AskFirst>
            )}
          </div>
          <p role="status" className="text-sm text-gray-700">
            {test.data && t(`Gesendet an ${test.data.data.to}.`)}
            {test.error && (
              <span className="text-red-700">
                {t(
                  bookingProblem(
                    test.error,
                    "Die E-Mail ließ sich nicht senden. Bitte später noch einmal."
                  )
                )}
              </span>
            )}
          </p>
        </div>
      </WithPreview>
      <SaveRow {...draft.row} />
    </>
  );
};

export default TextsEditor;

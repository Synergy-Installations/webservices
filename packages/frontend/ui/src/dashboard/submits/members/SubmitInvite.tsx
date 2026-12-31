import { useState } from "react";
import {
  invitationErrorMessage,
  useInviteToSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/membersApi";
import { Loader2, UserPlus } from "lucide-react";
import { buttonClasses, inputClasses } from "../../shared/page/classes";
import { SUBMIT_RIGHT_HINTS } from "./rightsWords";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface SubmitInviteProps {
  submitId: string;
  /** While the member list is being edited: save or cancel first. */
  disabled: boolean;
}

const RIGHT_OPTIONS = [
  { value: "write", label: "Schreiben" },
  { value: "assignRights", label: "Rechte zuteilen" },
];

/**
 * New people may read and write at first (read alone confused people), the
 * same default as the server's DEFAULT_MEMBER_RIGHTS. "Schreiben" can be
 * unticked for read-only access.
 */
const DEFAULT_RIGHTS = ["write"];

/**
 * "Per E-Mail einladen": anyone, with or without an account. Shown to the
 * admin of the project and to members with "Rechte zuteilen" (the server
 * checks it again).
 */
export const SubmitInvite = ({ submitId, disabled }: SubmitInviteProps) => {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const [emailAddress, setEmailAddress] = useState("");
  const [name, setName] = useState("");
  const [rights, setRights] = useState<string[]>(DEFAULT_RIGHTS);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [invite, { isLoading }] = useInviteToSubmitMutation();

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled || isLoading) return;
    setNotice(null);
    const result = await invite({
      submitId,
      emailAddress,
      name,
      rights: ["read", ...rights],
    });
    if ("error" in result) {
      setNotice({ ok: false, text: invitationErrorMessage(result.error) });
      return;
    }
    const data = result.data?.data;
    setNotice({
      ok: data?.mailSent !== false || data?.status === "already-member",
      text: data?.message ?? t("Erledigt."),
    });
    setEmailAddress("");
    setName("");
    setRights(DEFAULT_RIGHTS);
  };

  if (!isOpen) {
    return (
      <div className="mt-4 border-t border-gray-100 pt-4">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(true)}
          className={buttonClasses("primary")}
        >
          <UserPlus className="h-5 w-5" aria-hidden="true" />
          {t("Person einladen")}
        </button>
        {disabled && (
          <p className="mt-2 text-sm text-gray-600">
            {t("Zum Einladen bitte zuerst speichern oder abbrechen.")}
          </p>
        )}
      </div>
    );
  }

  const checkboxClasses =
    "h-5 w-5 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-cyan-700 disabled:opacity-60";

  return (
    <form
      onSubmit={onSubmit}
      className="mt-4 flex flex-col gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4"
    >
      <div>
        <h4 className="text-base font-semibold text-gray-900">
          {t("Person einladen")}
        </h4>
        <p className="mt-1 text-sm text-gray-600">
          {t(
            "Die Person bekommt eine E-Mail mit einem Link. Wer noch kein Konto hat, legt dort kostenlos eines an."
          )}
        </p>
      </div>
      <label className="text-sm font-medium text-gray-900">
        {t("E-Mail-Adresse")}
        <input
          type="email"
          required
          autoFocus
          placeholder={t("name@beispiel.at")}
          value={emailAddress}
          disabled={disabled || isLoading}
          onChange={(event) => setEmailAddress(event.target.value)}
          className={`${inputClasses} mt-1 font-normal disabled:bg-gray-100`}
        />
      </label>
      <label className="text-sm font-medium text-gray-900">
        {t("Name (freiwillig)")}
        <input
          type="text"
          value={name}
          disabled={disabled || isLoading}
          onChange={(event) => setName(event.target.value)}
          className={`${inputClasses} mt-1 font-normal disabled:bg-gray-100`}
        />
      </label>
      <fieldset>
        <legend className="text-sm font-medium text-gray-900">
          {t("Was darf die Person?")}
        </legend>
        <label className="flex min-h-[44px] items-center gap-3 py-1.5">
          <input
            type="checkbox"
            checked
            disabled
            readOnly
            className={checkboxClasses}
          />
          <span className="text-sm">
            <span className="font-medium text-gray-900">{t("Lesen")}</span>
            <span className="text-gray-600">
              {" "}
              – {t(SUBMIT_RIGHT_HINTS.read)}
            </span>
          </span>
        </label>
        {RIGHT_OPTIONS.map((option) => (
          <label
            key={option.value}
            className="flex min-h-[44px] cursor-pointer items-center gap-3 py-1.5"
          >
            <input
              type="checkbox"
              className={checkboxClasses}
              checked={rights.includes(option.value)}
              disabled={disabled || isLoading}
              onChange={(event) =>
                setRights((previous) =>
                  event.target.checked
                    ? [...previous, option.value]
                    : previous.filter((right) => right !== option.value)
                )
              }
            />
            <span className="text-sm">
              <span className="font-medium text-gray-900">
                {t(option.label)}
              </span>
              <span className="text-gray-600">
                {" "}
                – {t(SUBMIT_RIGHT_HINTS[option.value])}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {notice && (
        <p
          role="status"
          className={`text-sm ${notice.ok ? "text-green-800" : "text-red-700"}`}
        >
          {t(notice.text)}
        </p>
      )}
      {disabled && (
        <p className="text-sm text-gray-600">
          {t("Zum Einladen bitte zuerst speichern oder abbrechen.")}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setIsOpen(false);
            setNotice(null);
          }}
          className={buttonClasses("quiet")}
        >
          {t("Schließen")}
        </button>
        <button
          type="submit"
          disabled={disabled || isLoading || !emailAddress.trim()}
          className={buttonClasses("primary")}
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Einladung senden")}
        </button>
      </div>
    </form>
  );
};

export default SubmitInvite;

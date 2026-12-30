import { useState } from "react";
import {
  invitationErrorMessage,
  useInviteToSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/membersApi";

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
      text: data?.message ?? "Erledigt.",
    });
    setEmailAddress("");
    setName("");
    setRights(DEFAULT_RIGHTS);
  };

  return (
    <form
      onSubmit={onSubmit}
      className="mt-4 flex flex-col gap-2 p-3 border border-gray-200 rounded-lg dark:border-gray-700"
    >
      <h4 className="text-lg font-semibold">Per E-Mail einladen</h4>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Wer noch kein Konto hat, bekommt einen Link und legt kostenlos ein Konto
        an. Danach ist die Person direkt im Projekt.
      </p>
      <div className="flex flex-col xs:flex-row gap-2">
        <input
          type="email"
          required
          placeholder="E-Mail-Adresse"
          value={emailAddress}
          disabled={disabled || isLoading}
          onChange={(event) => setEmailAddress(event.target.value)}
          className="w-full text-sm px-3 py-2 border border-gray-300 rounded-lg dark:border-gray-700 dark:bg-gray-700 dark:text-gray-300 focus:outline-none disabled:bg-gray-100"
        />
        <input
          type="text"
          placeholder="Name (freiwillig)"
          value={name}
          disabled={disabled || isLoading}
          onChange={(event) => setName(event.target.value)}
          className="w-full text-sm px-3 py-2 border border-gray-300 rounded-lg dark:border-gray-700 dark:bg-gray-700 dark:text-gray-300 focus:outline-none disabled:bg-gray-100"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-900 dark:text-gray-300">
        <span>Rechte:</span>
        <label className="flex items-center gap-1 text-gray-500">
          <input type="checkbox" checked disabled className="rounded" />
          Lesen
        </label>
        {RIGHT_OPTIONS.map((option) => (
          <label key={option.value} className="flex items-center gap-1">
            <input
              type="checkbox"
              className="rounded"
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
            {option.label}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={disabled || isLoading || !emailAddress.trim()}
          className="inline-flex items-center justify-center w-fit px-4 py-2 text-sm font-medium rounded-lg text-gray-100 hover:text-white bg-synergy-light-blue disabled:opacity-50 disabled:cursor-not-allowed dark:bg-gray-800 dark:hover:bg-gray-700"
        >
          {isLoading ? "Wird gesendet …" : "Einladen"}
        </button>
        {disabled && (
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Zum Einladen bitte zuerst speichern oder abbrechen.
          </span>
        )}
      </div>
      {notice && (
        <p
          className={`text-sm ${
            notice.ok
              ? "text-green-700 dark:text-green-400"
              : "text-red-600 dark:text-red-400"
          }`}
        >
          {notice.text}
        </p>
      )}
    </form>
  );
};

export default SubmitInvite;

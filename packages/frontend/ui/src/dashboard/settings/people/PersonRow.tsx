"use client";

import { ChevronDown, Mail, UserMinus } from "lucide-react";
import { useId, useState } from "react";
import {
  useRemindCompanyPersonMutation,
  useRemoveCompanyPersonMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companies";
import type { CompanyPerson } from "@com.synergy/frontend-backend-dashboard/companies/people";
import { RIGHTS_TEMPLATES } from "@com.synergy/frontend-backend-dashboard/rightsTemplates";
import { useUpdateAdminUserMutation } from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { UserRights } from "../../montagekalender/UserRights";
import {
  MoreMenu,
  ProblemText,
  Question,
  SelectField,
} from "../../offers/fields";
import { buttonClasses } from "../../shared/page/classes";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { settingsProblem } from "../settingsProblem";
import { isInstaller, personName } from "./personDisplay";
import { useT } from "../../shared/language/useT";

const LAST_ADMIN =
  "Mindestens ein Administrator muss bleiben. Geben Sie zuerst jemand anderem Admin-Rechte.";

const isCode = (error: unknown, code: string): boolean =>
  (error as { data?: { error?: unknown } } | null)?.data?.error === code;

/** Somebody of the company: rights, team, invite again, remove. */
export const PersonRow = ({
  person,
  isSelf,
  teams,
  companyName,
  onDone,
}: {
  person: CompanyPerson;
  isSelf: boolean;
  teams: Record<string, string>;
  companyName: string;
  /** With a sentence about what happened. */
  onDone: (message: string) => void;
}) => {
  const t = useT();
  const [remind, { isLoading: isReminding }] = useRemindCompanyPersonMutation();
  const [remove, { isLoading: isRemoving }] = useRemoveCompanyPersonMutation();
  const [update, { isLoading: isMoving }] = useUpdateAdminUserMutation();
  const [isOpen, setIsOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const panel = useId();
  const name = personName(person);
  const isAdmin = person.accessRights.includes("all:*");
  const team = person.montageTeamId ? teams[person.montageTeamId] : null;

  const sendAgain = async () => {
    setProblem(null);
    const result = await remind(person._id);
    if ("error" in result) {
      setProblem(
        isCode(result.error, "TOO_MANY")
          ? "Das waren gerade viele Einladungen. Bitte in einer Stunde noch einmal versuchen."
          : settingsProblem(result.error, "Die Einladung ging nicht hinaus.")
              .message
      );
      return;
    }
    if (result.data!.data.mailSent) {
      onDone(t(`Die Einladung ging noch einmal an ${person.emailAddress}.`));
    } else setProblem("Die Einladung ging nicht hinaus.");
  };

  const takeOut = async () => {
    setProblem(null);
    const result = await remove(person._id);
    if ("error" in result) {
      setIsAsking(false);
      setProblem(
        isCode(result.error, "LAST_ADMIN")
          ? LAST_ADMIN
          : settingsProblem(
              result.error,
              "Entfernen hat nicht geklappt. Bitte gleich noch einmal versuchen."
            ).message
      );
      return;
    }
    const { projects } = result.data!.data;
    onDone(
      t(
        `${name} ist entfernt${projects ? ` und aus ${projects === 1 ? "einem Projekt" : `${projects} Projekten`} herausgenommen` : ""}.`
      )
    );
  };

  const move = async (montageTeamId: string) => {
    setProblem(null);
    const result = await update({
      id: person._id,
      montageTeamId: montageTeamId || null,
    });
    if ("error" in result) setProblem(settingsProblem(result.error).message);
  };

  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words font-semibold text-gray-900">
            {name}
            {isSelf && (
              <span className="font-normal text-gray-600"> {t("(Sie)")}</span>
            )}
          </p>
          {name !== person.emailAddress && (
            <p className="break-all text-sm text-gray-600">
              {person.emailAddress}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <StatusBadge tone="info">{t("Administrator")}</StatusBadge>
          )}
          {team && <StatusBadge>{team}</StatusBadge>}
          {isInstaller(person) && !team && (
            <StatusBadge>{t(RIGHTS_TEMPLATES.installer.name)}</StatusBadge>
          )}
          {!person.hasAccount && (
            <StatusBadge tone="warning">
              {t("Noch nicht angemeldet")}
            </StatusBadge>
          )}
        </div>
        <div className="flex flex-wrap items-center">
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={panel}
            onClick={() => setIsOpen(!isOpen)}
            className={buttonClasses("quiet", "!px-3")}
          >
            {t("Rechte")}
            <span className="sr-only"> {t(`von ${name}`)}</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          <MoreMenu
            about={name}
            disabled={isReminding || isRemoving}
            actions={[
              !person.hasAccount && {
                label: t("Einladung noch einmal senden"),
                icon: Mail,
                onClick: sendAgain,
              },
              {
                label: t("Aus der Firma entfernen"),
                icon: UserMinus,
                isDanger: true,
                onClick: () => {
                  setProblem(null);
                  setIsAsking(true);
                },
              },
            ]}
          />
        </div>
      </div>
      {isAsking && (
        <div className="mt-3">
          <Question
            confirm={t(isSelf ? "Ja, mich entfernen" : "Ja, entfernen")}
            variant="danger"
            isBusy={isRemoving}
            onConfirm={takeOut}
            onCancel={() => setIsAsking(false)}
          >
            <p className="font-semibold">{t(`${name} entfernen?`)}</p>
            <p className="mt-1">
              {t(
                `${isSelf ? "Sie haben danach sofort keinen Zugriff mehr." : `Entfernen nimmt sofort jeden Zugriff in ${companyName}.`} Was die Person geschrieben und hochgeladen hat, bleibt. Wo sie selbst Kunde eines Projekts ist, bleibt sie das auch.`
              )}
            </p>
          </Question>
        </div>
      )}
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
      <div
        id={panel}
        hidden={!isOpen}
        className="mt-3 border-t border-gray-100 pt-3 text-sm text-gray-900"
      >
        {isOpen && (
          <>
            <UserRights user={person} isSelf={isSelf} />
            {Object.keys(teams).length > 0 && (
              <SelectField
                label={t("Montageteam")}
                empty={t("Kein Team")}
                className="mt-3 max-w-xs"
                options={teams}
                value={person.montageTeamId ?? ""}
                disabled={isMoving}
                onChange={move}
              />
            )}
          </>
        )}
      </div>
    </li>
  );
};

export default PersonRow;

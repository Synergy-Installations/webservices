"use client";

import { useState } from "react";
import { useInviteCompanyPersonMutation } from "@com.synergy/frontend-backend-dashboard/api/companies";
import { parsePersonInvitation } from "@com.synergy/frontend-backend-dashboard/companies/people";
import {
  RIGHTS_TEMPLATES,
  type RightsTemplateKey,
} from "@com.synergy/frontend-backend-dashboard/rightsTemplates";
import {
  ActionButton,
  ProblemText,
  SelectField,
  TextField,
} from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import {
  FIELDS_WRONG,
  type SettingsProblem,
  settingsProblem,
} from "../settingsProblem";
import { useT } from "../../shared/language/useT";

const EMPTY = {
  emailAddress: "",
  firstName: "",
  lastName: "",
  template: "",
  montageTeamId: "",
};

/** Names of the templates; „Subfirma“ only where it makes sense. */
const templateNames = (isOperator: boolean): Record<string, string> =>
  Object.fromEntries(
    (Object.keys(RIGHTS_TEMPLATES) as RightsTemplateKey[])
      // At SYNERGIE a Subfirma is invited to a project, not into the company.
      .filter((key) => !isOperator || key !== "subcontractor")
      .map((key) => [key, RIGHTS_TEMPLATES[key].name])
  );

/** Invites somebody into the company. What was typed stays if it fails. */
export const InviteForm = ({
  isOperator,
  teams,
  onDone,
  onCancel,
}: {
  isOperator: boolean;
  /** Id and name; empty if there are none. */
  teams: Record<string, string>;
  /** With a sentence about what happened. */
  onDone: (message: string) => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const [invite, { isLoading }] = useInviteCompanyPersonMutation();
  const [draft, setDraft] = useState(EMPTY);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const errors = problem?.fields ?? {};
  const set = (field: keyof typeof EMPTY) => (value: string) =>
    setDraft((current) => ({ ...current, [field]: value }));
  const hint = Object.prototype.hasOwnProperty.call(
    RIGHTS_TEMPLATES,
    draft.template
  )
    ? RIGHTS_TEMPLATES[draft.template as RightsTemplateKey].hint
    : null;

  const submit = async () => {
    const input = { ...draft, montageTeamId: draft.montageTeamId || null };
    const parsed = parsePersonInvitation(input, isOperator);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await invite(input);
    if ("error" in result) {
      setProblem(
        settingsProblem(
          result.error,
          "Die Einladung hat nicht geklappt. Ihre Eingaben stehen noch da, bitte gleich noch einmal versuchen."
        )
      );
      return;
    }
    const address = parsed.value.emailAddress;
    onDone(
      t(
        result.data!.data.mailSent
          ? `Die Einladung ging an ${address}.`
          : `${address} gehört jetzt zu Ihrer Firma. Die E-Mail ging aber nicht hinaus: Bitte sagen Sie der Person, dass sie sich mit genau dieser Adresse anmelden kann.`
      )
    );
  };

  return (
    <Card title={t("Person einladen")} highlight>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={t("E-Mail-Adresse")}
            type="email"
            autoFocus
            className="sm:col-span-2"
            value={draft.emailAddress}
            error={t(errors.emailAddress)}
            onChange={set("emailAddress")}
          />
          <TextField
            label={t("Vorname")}
            value={draft.firstName}
            error={t(errors.firstName)}
            onChange={set("firstName")}
          />
          <TextField
            label={t("Nachname")}
            value={draft.lastName}
            error={t(errors.lastName)}
            onChange={set("lastName")}
          />
          <SelectField
            label={t("Arbeitet als")}
            empty={t("Bitte wählen")}
            options={t.all(templateNames(isOperator))}
            value={draft.template}
            error={t(errors.template)}
            help={
              !isOperator &&
              draft.template === "installer" &&
              !draft.montageTeamId
                ? t(
                    "Sieht nur Projekte, zu denen Sie die Person einladen, und dort alles für die Arbeit. Preise nie."
                  )
                : t(hint ?? "Einzelne Rechte können Sie danach ändern.")
            }
            onChange={set("template")}
          />
          {Object.keys(teams).length > 0 && (
            <SelectField
              label={t("Montageteam")}
              empty={t("Kein Team")}
              options={teams}
              value={draft.montageTeamId}
              error={t(errors.montageTeamId)}
              onChange={set("montageTeamId")}
            />
          )}
        </div>
        <ProblemText className="mt-3">{t(problem?.message)}</ProblemText>
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
            {t("Einladen")}
          </ActionButton>
          <ActionButton variant="quiet" disabled={isLoading} onClick={onCancel}>
            {t("Abbrechen")}
          </ActionButton>
          {/* Return in a field sends the form as well. */}
          <button
            type="submit"
            hidden
            aria-hidden="true"
            disabled={isLoading}
          />
        </div>
      </form>
    </Card>
  );
};

export default InviteForm;

"use client";

import { useState } from "react";
import { useSaveCompanySignInMutation } from "@com.synergy/frontend-backend-dashboard/api/companySignIn";
import {
  NEWCOMER_ROLES,
  type NewcomerRole,
  type SignInView,
} from "@com.synergy/frontend-backend-dashboard/portal/signInRules";
import { RIGHTS_TEMPLATES } from "@com.synergy/frontend-backend-dashboard/rightsTemplates";
import {
  ActionButton,
  CheckField,
  ProblemText,
  SelectField,
} from "../../offers/fields";
import { settingsProblem } from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { useT } from "../../shared/language/useT";

const ROLES = Object.fromEntries(
  NEWCOMER_ROLES.map((role) => [role, RIGHTS_TEMPLATES[role].name])
);
const SHOWN = 5;

/** Who comes in with the account of the company, and whether only so. */
export const SignInRules = ({ view }: { view: SignInView }) => {
  const t = useT();
  const [save, { isLoading, error, isSuccess }] =
    useSaveCompanySignInMutation();
  const [role, setRole] = useState<NewcomerRole>(view.role);
  const [only, setOnly] = useState(view.only);
  const [emergencyIds, setEmergencyIds] = useState(view.emergencyIds);
  const problem = error ? settingsProblem(error) : null;
  const errors = problem?.fields ?? {};
  const outside = view.others.filter(({ id }) => !emergencyIds.includes(id));
  // The provider of the company is asked for these: no way in without it.
  const needsProvider = view.admins.some(
    ({ id, hasCompanyAddress }) =>
      hasCompanyAddress && emergencyIds.includes(id)
  );
  return (
    <Card title={t("Wer hineinkommt")}>
      <div className="flex flex-col gap-4">
        <SelectField
          label={t("Neue Leute sind")}
          value={role}
          options={t.all(ROLES)}
          error={t(errors.role)}
          onChange={(value) => setRole(value as NewcomerRole)}
        />
        <div>
          <CheckField
            label={t("Nur noch mit dem Firmenkonto")}
            checked={only}
            onChange={setOnly}
          />
          <ProblemText className="mt-1">{t(errors.only)}</ProblemText>
        </div>
        {only && (
          <>
            <fieldset>
              <legend className="text-sm font-medium text-gray-900">
                {t(
                  "Notzugang: Diese Administratoren kommen auch anders hinein"
                )}
              </legend>
              {view.admins.map(({ id, name }) => (
                <CheckField
                  key={id}
                  label={name}
                  checked={emergencyIds.includes(id)}
                  onChange={(isChosen) =>
                    setEmergencyIds((ids) =>
                      isChosen ? [...ids, id] : ids.filter((one) => one !== id)
                    )
                  }
                />
              ))}
              <ProblemText className="mt-1">
                {t(errors.emergencyIds)}
              </ProblemText>
              {needsProvider && (
                <p className="mt-1 max-w-prose text-sm text-gray-600">
                  {t(
                    `Mit einer Adresse von ${view.domain} braucht auch der Notzugang Ihren Anbieter. Sicherer ist eine Person mit einer anderen E-Mail-Adresse.`
                  )}
                </p>
              )}
            </fieldset>
            {outside.length > 0 && (
              <p className="max-w-prose text-sm text-gray-900">
                {t(
                  `Noch nie damit angemeldet und dann draußen, bis sie es tun: ${outside
                    .slice(0, SHOWN)
                    .map(({ name }) => name)
                    .join(
                      ", "
                    )}${outside.length > SHOWN ? ` und ${outside.length - SHOWN} weitere` : ""}.`
                )}
              </p>
            )}
          </>
        )}
        {problem && !Object.keys(errors).length && (
          <ProblemText>{t(problem.message)}</ProblemText>
        )}
        <div className="flex items-center gap-3">
          <ActionButton
            variant="primary"
            isBusy={isLoading}
            onClick={() => save({ role, only, emergencyIds })}
          >
            {t("Speichern")}
          </ActionButton>
          <p role="status" className="text-sm text-green-800">
            {t(isSuccess && !isLoading ? "Gespeichert." : "")}
          </p>
        </div>
      </div>
    </Card>
  );
};

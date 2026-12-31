"use client";

import { useState } from "react";
import { useAddCompanyDomainMutation } from "@com.synergy/frontend-backend-dashboard/api/companies";
import {
  parseDomain,
  type Purposes,
} from "@com.synergy/frontend-backend-dashboard/companies/domains";
import { ActionButton, ProblemText, TextField } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { settingsProblem } from "../settingsProblem";
import { PurposeFields } from "./PurposeFields";

/** Adds an own address; the entries for the provider come right after. */
export const NewDomain = ({
  mayHaveDashboard,
  onDone,
}: {
  mayHaveDashboard: boolean;
  onDone: () => void;
}) => {
  const [add, { isLoading }] = useAddCompanyDomainMutation();
  const [host, setHost] = useState("");
  const [purposes, setPurposes] = useState<Purposes>({
    website: true,
    dashboard: false,
  });
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    const parsed = parseDomain(host);
    setProblem(null);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    const result = await add({ host: parsed.value, purposes });
    if (!("error" in result)) return onDone();
    const { message, fields } = settingsProblem(result.error);
    setError(fields.host);
    setProblem(fields.host ? null : message);
  };

  return (
    <Card title="Eigene Adresse hinzufügen" highlight>
      <TextField
        label="Adresse"
        autoFocus
        placeholder="portal.firma.at"
        className="max-w-md"
        help="Nehmen Sie etwas vor Ihrer Hauptadresse, zum Beispiel portal. Ihre Website bleibt, wie sie ist."
        value={host}
        error={error}
        disabled={isLoading}
        onChange={(value) => {
          setHost(value);
          setError(undefined);
        }}
      />
      <div className="mt-4">
        <PurposeFields
          value={purposes}
          mayHaveDashboard={mayHaveDashboard}
          disabled={isLoading}
          onChange={setPurposes}
        />
      </div>
      <ProblemText className="mt-3">{problem}</ProblemText>
      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" isBusy={isLoading} onClick={submit}>
          Weiter zu den Einträgen
        </ActionButton>
        <ActionButton variant="quiet" disabled={isLoading} onClick={onDone}>
          Abbrechen
        </ActionButton>
      </div>
    </Card>
  );
};

export default NewDomain;

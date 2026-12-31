"use client";

import { type ReactNode, useState } from "react";
import {
  useContinueCompanySignInMutation,
  useEndCompanySignInMutation,
  useGetCompanySignInQuery,
} from "@com.synergy/frontend-backend-dashboard/api/companySignIn";
import {
  PLAN_HINT,
  runsInApp,
} from "@com.synergy/frontend-backend-dashboard/billing/planHint";
import {
  SIGN_IN_PROVIDERS,
  SIGN_IN_STAGES,
  type SignInProvider,
  type SignInView,
} from "@com.synergy/frontend-backend-dashboard/portal/signInRules";
import {
  ActionButton,
  Hint,
  ProblemText,
  Question,
  SelectField,
  TextField,
} from "../../offers/fields";
import { EntryValue } from "../../settings/addresses/DomainCard";
import { SettingsLoading } from "../../settings/SettingsLoading";
import { settingsProblem } from "../../settings/settingsProblem";
import { Card } from "../../shared/page/Card";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { SignInRules } from "./SignInRules";
import { useT } from "../../shared/language/useT";

/** What the fields are called at the provider. */
const AT_PROVIDER: Record<
  SignInProvider,
  { where: string; entityId: string; acsUrl: string; metadata: string }
> = {
  microsoft: {
    where:
      "Im Entra Admin Center unter „Unternehmensanwendungen“ eine eigene Anwendung anlegen und dort „Einmaliges Anmelden“ → „SAML“ wählen.",
    entityId: "Bezeichner (Entitäts-ID)",
    acsUrl: "Antwort-URL",
    metadata: "App-Verbundmetadaten-URL",
  },
  google: {
    where:
      "In der Google Admin-Konsole unter „Web- und mobile Apps“ eine benutzerdefinierte SAML-App hinzufügen.",
    entityId: "Entitäts-ID",
    acsUrl: "ACS-URL",
    metadata: "IdP-Metadaten",
  },
  okta: {
    where: "In Okta unter „Applications“ eine neue SAML-2.0-App anlegen.",
    entityId: "Audience URI (SP Entity ID)",
    acsUrl: "Single sign-on URL",
    metadata: "Metadata URL",
  },
  other: {
    where: "Bei Ihrem Anbieter eine neue Anwendung mit SAML 2.0 anlegen.",
    entityId: "Entity ID",
    acsUrl: "ACS-URL",
    metadata: "Metadaten-Adresse",
  },
};

type Run = ReturnType<typeof useContinueCompanySignInMutation>[0];
interface StepProps {
  view: SignInView;
  run: (body: Parameters<Run>[0]) => Promise<void>;
  isBusy: boolean;
  errors: Record<string, string | undefined>;
}

const DomainStep = ({ view, run, isBusy, errors }: StepProps) => {
  const t = useT();
  const [domain, setDomain] = useState(view.domain);
  return (
    <div className="flex flex-col gap-3">
      <TextField
        label={t("Was steht in Ihren E-Mail-Adressen nach dem @?")}
        placeholder="firma.at"
        value={domain}
        error={t(errors.domain)}
        onChange={setDomain}
      />
      <div>
        <ActionButton
          variant="primary"
          isBusy={isBusy}
          onClick={() => run({ action: "domain", domain })}
        >
          {t("Weiter")}
        </ActionButton>
      </div>
    </div>
  );
};

const ProofStep = ({ view, run, isBusy, errors }: StepProps) => {
  const t = useT();
  const [isChanging, setIsChanging] = useState(false);
  if (isChanging) {
    return <DomainStep view={view} run={run} isBusy={isBusy} errors={errors} />;
  }
  return (
    <div className="flex flex-col gap-3 text-sm text-gray-900">
      <p className="max-w-prose">
        {t(
          `Tragen Sie bei Ihrem Domain-Anbieter diese Zeile ein. Damit zeigen Sie, dass ${view.domain} Ihnen gehört.`
        )}
      </p>
      <dl className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3">
        <EntryValue label={t("Typ")} text={t("TXT")} />
        <EntryValue label={t("Name")} text={view.entry?.name ?? ""} canCopy />
        <EntryValue label={t("Wert")} text={view.entry?.value ?? ""} canCopy />
      </dl>
      <ProblemText>{t(errors.entry)}</ProblemText>
      <div className="flex flex-wrap gap-2">
        <ActionButton
          variant="primary"
          isBusy={isBusy}
          onClick={() => run({ action: "check" })}
        >
          {t("Prüfen")}
        </ActionButton>
        <ActionButton
          variant="quiet"
          disabled={isBusy}
          onClick={() => setIsChanging(true)}
        >
          {t("Andere Domain")}
        </ActionButton>
      </div>
    </div>
  );
};

const ProviderStep = ({ run, isBusy }: StepProps) => {
  const t = useT();
  const [provider, setProvider] = useState<SignInProvider>("microsoft");
  return (
    <div className="flex flex-col gap-3">
      <SelectField
        label={t("Womit melden sich Ihre Leute in der Firma an?")}
        value={provider}
        options={Object.fromEntries(
          Object.entries(SIGN_IN_PROVIDERS).map(([key, { name }]) => [
            key,
            name,
          ])
        )}
        onChange={(value) => setProvider(value as SignInProvider)}
      />
      <div>
        <ActionButton
          variant="primary"
          isBusy={isBusy}
          onClick={() => run({ action: "provider", provider })}
        >
          {t("Weiter")}
        </ActionButton>
      </div>
    </div>
  );
};

const MetadataStep = ({ view, run, isBusy, errors }: StepProps) => {
  const t = useT();
  const [metadataUrl, setMetadataUrl] = useState(view.metadataUrl);
  const words = AT_PROVIDER[view.provider ?? "other"];
  return (
    <div className="flex flex-col gap-4 text-sm text-gray-900">
      <p className="max-w-prose">{t(`${words.where} Dort eintragen:`)}</p>
      <dl className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3">
        <EntryValue label={t(words.entityId)} text={view.entityId} canCopy />
        <EntryValue label={t(words.acsUrl)} text={view.acsUrl} canCopy />
      </dl>
      <p className="max-w-prose">
        {t(
          "Die E-Mail-Adresse muss als „mail“ mitkommen, der Name als „firstName“ und „lastName“."
        )}
      </p>
      <div className="flex flex-col gap-3">
        <TextField
          label={t(`„${words.metadata}“ von dort`)}
          placeholder="https://"
          value={metadataUrl}
          error={t(errors.metadataUrl)}
          onChange={setMetadataUrl}
        />
        <label className="text-sm text-gray-700">
          {t("Oder die Metadaten-Datei:")}{" "}
          <input
            type="file"
            accept=".xml,text/xml,application/xml"
            disabled={isBusy}
            className="mt-1 block w-full text-sm"
            onChange={async ({ target }) => {
              const metadata = await target.files?.[0]?.text();
              target.value = "";
              if (metadata) await run({ action: "metadata", metadata });
            }}
          />
        </label>
        <div>
          <ActionButton
            variant="primary"
            isBusy={isBusy}
            onClick={() => run({ action: "metadata", metadataUrl })}
          >
            {t("Speichern")}
          </ActionButton>
        </div>
      </div>
    </div>
  );
};

const ReadyStep = ({ view, run, isBusy }: StepProps) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      <Hint title={t("Vor dem Einschalten")}>
        {t(
          `Danach melden sich alle mit einer Adresse von ${view.domain} nur mehr über Ihr Firmenkonto an. Bleiben Sie hier angemeldet, bis es bei jemand anderem geklappt hat. So können Sie es gleich wieder ausschalten.`
        )}
      </Hint>
      <div>
        <ActionButton
          variant="primary"
          isBusy={isBusy}
          onClick={() => run({ action: "activate" })}
        >
          {t("Einschalten")}
        </ActionButton>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium text-gray-900">
          {t("Angaben des Anbieters ändern")}
        </summary>
        <div className="mt-3">
          <MetadataStep view={view} run={run} isBusy={isBusy} errors={{}} />
        </div>
      </details>
    </div>
  );
};

const STEPS: Record<
  Exclude<SignInView["stage"], "active">,
  { title: string; Step: (props: StepProps) => ReactNode }
> = {
  domain: { title: "Ihre Domain", Step: DomainStep },
  proof: { title: "Domain bestätigen", Step: ProofStep },
  provider: { title: "Ihr Anbieter", Step: ProviderStep },
  metadata: { title: "Beim Anbieter eintragen", Step: MetadataStep },
  ready: { title: "Einschalten", Step: ReadyStep },
};

/** „Anmeldung“: an admin connects the accounts of the company. */
export const CompanySignIn = () => {
  const t = useT();
  const query = useGetCompanySignInQuery();
  const [next, moving] = useContinueCompanySignInMutation();
  const [end, ending] = useEndCompanySignInMutation();
  const [problem, setProblem] = useState<ReturnType<
    typeof settingsProblem
  > | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const view = query.data?.data;
  if (!view) return <SettingsLoading query={query} />;
  if (!view.isInPlan && !view.domain) {
    return (
      <p className="text-sm text-gray-700">
        {t("Das ist in Ihrem Paket nicht enthalten.")}
        {!runsInApp() && ` ${t(PLAN_HINT)}`}
      </p>
    );
  }
  const run: StepProps["run"] = async (body) => {
    setProblem(null);
    const result = await next(body);
    if ("error" in result) setProblem(settingsProblem(result.error));
  };
  const errors = problem?.fields ?? {};
  // A field says it itself; everything else is said below.
  const hasField = Object.keys(errors).length > 0;
  const number = SIGN_IN_STAGES.indexOf(view.stage) + 1;
  const current = view.stage === "active" ? null : STEPS[view.stage];

  return (
    <div className="flex flex-col gap-4">
      {current ? (
        <Card title={t(current.title)}>
          <p className="mb-3 text-sm text-gray-600">
            {t(`Schritt ${number} von ${SIGN_IN_STAGES.length - 1}`)}
          </p>
          <current.Step
            key={view.stage}
            view={view}
            run={run}
            isBusy={moving.isLoading}
            errors={errors}
          />
        </Card>
      ) : (
        <Card title={view.domain}>
          <StatusBadge tone="success">{t("Eingeschaltet")}</StatusBadge>
          <p className="mt-2 max-w-prose text-sm text-gray-700">
            {t(
              `${view.viaCompany ? `${view.viaCompany === 1 ? "Eine Person hat" : `${view.viaCompany} Personen haben`} sich schon damit angemeldet.` : "Bisher hat sich noch niemand damit angemeldet."} Wer neu dazukommt, gehört von selbst zu Ihrer Firma.`
            )}
          </p>
          <div className="mt-3">
            <ActionButton
              isBusy={moving.isLoading}
              onClick={() => run({ action: "pause" })}
            >
              {t("Ausschalten")}
            </ActionButton>
          </div>
          <ProblemText className="mt-3">{t(errors.only)}</ProblemText>
        </Card>
      )}
      <ProblemText>{t(hasField ? null : problem?.message)}</ProblemText>
      {(view.stage === "ready" || view.stage === "active") && (
        <SignInRules view={view} />
      )}
      {view.domain &&
        (isAsking ? (
          <Question
            confirm={t("Ja, entfernen")}
            variant="danger"
            isBusy={ending.isLoading}
            onConfirm={async () => {
              setProblem(null);
              const result = await end();
              if ("error" in result) setProblem(settingsProblem(result.error));
              setIsAsking(false);
            }}
            onCancel={() => setIsAsking(false)}
          >
            <p className="font-semibold">
              {t("Die Anmeldung mit dem Firmenkonto entfernen?")}
            </p>
            <p className="mt-1">
              {t(
                "Ihre Leute bleiben. Sie melden sich dann mit ihrer E-Mail-Adresse an."
              )}
            </p>
          </Question>
        ) : (
          <div>
            <ActionButton variant="flush" onClick={() => setIsAsking(true)}>
              {t("Alles entfernen")}
            </ActionButton>
          </div>
        ))}
    </div>
  );
};

export default CompanySignIn;

"use client";

import { Check } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  useGetSignUpQuery,
  useGetStartQuery,
  useMakeSampleMutation,
} from "@com.synergy/frontend-backend-dashboard/api/companyStart";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  SIGN_UP_STEPS,
  type SignUpStep,
} from "@com.synergy/frontend-backend-dashboard/portal/signUpRules";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { useIsApp } from "../billing/inApp";
import { PricingLink } from "../billing/PricingLink";
import SubscriptionSection from "../billing/SubscriptionSection";
import { openCompany } from "../companies/openCompany";
import { ActionButton, ProblemText, QueryState } from "../offers/fields";
import { LookCard } from "../settings/LookCard";
import { PeopleSettings } from "../settings/PeopleSettings";
import { settingsProblem } from "../settings/settingsProblem";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { SignUpForm } from "./SignUpForm";
import { useT } from "../shared/language/useT";

const PAGE = "/dashboard/firma-anlegen";
const at = (step: SignUpStep) => `${PAGE}?schritt=${step}`;

/**
 * „Eigene Firma anlegen“ in short steps. After the first the company is
 * there and everything else can wait: the address says which step it is, so
 * the way back and a new tab work, and „So geht’s los“ takes over later.
 */
export const SignUpPage = () => {
  const t = useT();
  const { me } = useAccess();
  const { isOn, isLoading } = useFeatures();
  const asked = useSearchParams()?.get("schritt");
  const isApp = useIsApp();
  // The apps may not lead to anything one can buy.
  const steps = SIGN_UP_STEPS.filter(
    ({ key }) => key !== "plan" || (isOn("subscriptions") && !isApp)
  );
  const step = steps.find(({ key }) => key === asked) ?? steps[0];

  if (!me || isLoading) {
    return (
      <PageShell title={t("Eigene Firma anlegen")}>
        <p role="status" className="text-sm text-gray-600">
          {t("Wird geladen…")}
        </p>
      </PageShell>
    );
  }
  if (!isOn("companySignUp")) {
    return (
      <PageShell title={t("Eigene Firma anlegen")}>
        <EmptyState title={t("Das geht hier im Moment nicht.")} />
      </PageShell>
    );
  }
  // Only the first step is about a company that is not there yet.
  const isInCompany = me.isAdmin && me.company.kind !== "operator";
  const isFirst = step.key === "company" || !isInCompany;
  return (
    <PageShell
      title={isFirst ? t("Eigene Firma anlegen") : me.company.name}
      intro={t(
        isFirst
          ? "Danach laden Sie Ihre Leute ein und legen eigene Projekte an. Projekte, an denen Sie schon mitarbeiten, bleiben, wie sie sind."
          : "Alles hier können Sie auch später machen."
      )}
    >
      <Progress
        steps={steps}
        current={isFirst ? "company" : (step.key as SignUpStep)}
      />
      {isFirst ? (
        <FirstStep />
      ) : me.awaitsRelease ? (
        <Card title={t("Ihre Firma ist angelegt")} highlight>
          <p className="max-w-prose text-sm text-gray-900">
            {t(
              "Wir schauen sie uns noch kurz an. Sie bekommen eine E-Mail, sobald es weitergeht."
            )}
          </p>
        </Card>
      ) : (
        <LaterStep
          step={step.key as SignUpStep}
          next={steps[steps.indexOf(step) + 1]?.key}
        />
      )}
    </PageShell>
  );
};

const Progress = ({
  steps,
  current,
}: {
  steps: readonly { key: SignUpStep; name: string }[];
  current: SignUpStep;
}) => {
  const t = useT();
  const position = steps.findIndex(({ key }) => key === current);
  return (
    <ol
      aria-label={t("Schritte")}
      className="mb-4 flex flex-wrap gap-x-4 gap-y-2 text-sm"
    >
      {steps.map(({ key, name }, index) => (
        <li
          key={key}
          aria-current={index === position ? "step" : undefined}
          className={`flex items-center gap-2 ${
            index === position ? "font-semibold text-gray-900" : "text-gray-600"
          }`}
        >
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
              index <= position
                ? "bg-cyan-700 text-white"
                : "bg-gray-200 text-gray-700"
            }`}
          >
            {index < position ? (
              <Check className="h-4 w-4" aria-label={t("Erledigt")} />
            ) : (
              index + 1
            )}
          </span>
          {t(name)}
        </li>
      ))}
    </ol>
  );
};

const FirstStep = () => {
  const t = useT();
  const query = useGetSignUpQuery();
  const answer = query.data?.data;
  if (!answer) {
    return (
      <QueryState
        query={query}
        failed={t("Das konnte nicht geladen werden.")}
      />
    );
  }
  if (answer.problem) {
    return (
      <EmptyState title={t("Im Moment geht das nicht.")}>
        {t(answer.problem)}
      </EmptyState>
    );
  }
  // The page is loaded again, now in the new company.
  return (
    <div className="flex flex-col gap-4">
      <SignUpForm
        terms={answer.terms}
        onDone={({ id }) => openCompany(id, at("look"))}
      />
      <p className="text-sm">
        <PricingLink isThere={answer.hasPrices} />
      </p>
    </div>
  );
};

const LaterStep = ({
  step,
  next,
}: {
  step: SignUpStep;
  next: SignUpStep | undefined;
}) => {
  const t = useT();
  const router = useRouter();
  const start = useGetStartQuery().data?.data;
  const [makeSample, { isLoading }] = useMakeSampleMutation();
  const [problem, setProblem] = useState<string | null>(null);

  const finish = async () => {
    setProblem(null);
    // Whoever removed the sample project does not get it again.
    if (start && !start.sampleId && !start.done.project) {
      const result = await makeSample();
      if ("error" in result) {
        setProblem(settingsProblem(result.error).message);
        return;
      }
    }
    router.push("/dashboard");
  };

  return (
    <div className="flex flex-col gap-4">
      {step === "look" && <LookCard />}
      {step === "people" && <PeopleSettings />}
      {step === "plan" && <SubscriptionSection />}
      <ProblemText>{t(problem)}</ProblemText>
      <div className="flex flex-wrap gap-2">
        {next ? (
          <>
            <ActionButton
              variant="primary"
              onClick={() => router.push(at(next))}
            >
              {t("Weiter")}
            </ActionButton>
            <ActionButton variant="quiet" isBusy={isLoading} onClick={finish}>
              {t("Rest später machen")}
            </ActionButton>
          </>
        ) : (
          <ActionButton variant="primary" isBusy={isLoading} onClick={finish}>
            {t("Fertig")}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

export default SignUpPage;

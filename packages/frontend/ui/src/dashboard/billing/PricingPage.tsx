"use client";

import { Check, Minus } from "lucide-react";
import { useLocale, useMessages, useTranslations } from "next-intl";
import { useState } from "react";
import type { BillingInterval } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import {
  kindsToChoose,
  type Pricing,
  type PublicPlan,
  yearlySaving,
} from "@com.synergy/frontend-backend-dashboard/billing/pricing";
import type { NewCompanyKind } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Choice } from "../offers/fields";
import { buttonClasses, focusRing, linkClasses } from "../shared/page/classes";
import { useIsAppAfterLoad } from "./inApp";

const SIGN_UP = "/dashboard/firma-anlegen";
const CONTACT = "/kontakt";

type T = ReturnType<typeof useTranslations>;

/** „1.234,50 €“, in English „€1,234.50“. */
function useMoney(): (cents: number) => string {
  const locale = useLocale();
  if (locale !== "en") return formatCents;
  const english = new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
  });
  return (cents) => english.format(cents / 100);
}

const costOf = (plan: PublicPlan, interval: BillingInterval) =>
  interval === "year"
    ? { base: plan.yearCents, person: plan.personYearCents }
    : { base: plan.monthCents, person: plan.personMonthCents };

/**
 * /preise on the website. Names and texts of the plans come from the
 * operator, in German; everything around them is in the messages.
 */
export const PricingPage = ({ pricing }: { pricing: Pricing }) => {
  const t = useTranslations("LandingPage.Pricing");
  const locale = useLocale();
  const isApp = useIsAppAfterLoad();
  const { plans, canSignUp, daysWithoutPlan } = pricing;
  const hasBoth =
    plans.some(({ monthCents }) => monthCents !== null) &&
    plans.some(({ yearCents }) => yearCents !== null);
  const [interval, setInterval] = useState<BillingInterval>(
    plans.some(({ monthCents }) => monthCents !== null) ? "month" : "year"
  );
  const kinds = kindsToChoose(plans);
  const [kind, setKind] = useState<NewCompanyKind | undefined>(kinds[0]);
  const shown = plans.filter((plan) => !kind || plan.kinds.includes(kind));

  if (isApp) {
    return <p className="text-center text-base">{t("inApp")}</p>;
  }
  return (
    <div className="flex flex-col gap-12">
      <div>
        <div className="mb-6 flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
          {kind && (
            <Choice
              label={t("kind.label")}
              options={
                Object.fromEntries(
                  kinds.map((key) => [key, t(`kind.${key}`)])
                ) as Record<NewCompanyKind, string>
              }
              value={kind}
              onChange={setKind}
            />
          )}
          {hasBoth && (
            <Choice
              label={t("interval.label")}
              options={{ month: t("interval.month"), year: t("interval.year") }}
              value={interval}
              onChange={setInterval}
            />
          )}
        </div>
        <ul className="flex flex-wrap justify-center gap-4">
          {shown.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              interval={interval}
              canSignUp={canSignUp}
            />
          ))}
        </ul>
        <p className="mt-4 text-center text-sm text-gray-600">
          {t("net")}
          {canSignUp && daysWithoutPlan > 0 && (
            <> {t("withoutPlan", { days: daysWithoutPlan })}</>
          )}
        </p>
        {locale === "en" && (
          <p className="mt-1 text-center text-sm text-gray-600">
            {t("onlyGerman")}
          </p>
        )}
      </div>
      {shown.length > 1 && <Comparison plans={shown} pricing={pricing} t={t} />}
      <Questions />
      <p className="text-center text-sm">
        <Link href={CONTACT} className={linkClasses}>
          {t("contact")}
        </Link>
      </p>
    </div>
  );
};

const PlanCard = ({
  plan,
  interval,
  canSignUp,
}: {
  plan: PublicPlan;
  interval: BillingInterval;
  canSignUp: boolean;
}) => {
  const t = useTranslations("LandingPage.Pricing");
  const money = useMoney();
  const { base, person } = costOf(plan, interval);
  const per = t(`interval.per.${interval}`);
  const saving = interval === "year" ? yearlySaving(plan) : null;
  const persons =
    plan.limits.users === null
      ? t("anyPersons")
      : t("persons", { count: plan.limits.users });
  // Said below in any case, whatever was typed into the plan.
  const points = plan.points.filter((point) => point.trim() !== persons);
  return (
    <li className="flex w-full max-w-sm flex-col rounded-2xl border border-synergy-light-grey bg-white p-6 shadow-sm sm:w-80">
      <h2
        lang="de"
        className="break-words text-xl font-black text-synergy-dark-grey"
      >
        {plan.name}
      </h2>
      {plan.description && (
        <p lang="de" className="mt-1 break-words text-sm text-gray-600">
          {plan.description}
        </p>
      )}
      <p className="mt-4 text-synergy-dark-grey">
        {base === null ? (
          <span className="text-base font-semibold">
            {t(interval === "year" ? "onlyMonthly" : "onlyYearly")}
          </span>
        ) : base === 0 ? (
          <span className="text-3xl font-black">{t("free")}</span>
        ) : (
          <>
            <span className="text-3xl font-black">{money(base)}</span>{" "}
            <span className="text-sm">{per}</span>
          </>
        )}
      </p>
      <div className="mt-1 min-h-[1.25rem] text-sm text-gray-600">
        {saving !== null && <p>{t("saving", { amount: money(saving) })}</p>}
        {base !== null && plan.trialDays > 0 && (
          <p>{t("trial", { days: plan.trialDays })}</p>
        )}
      </div>
      <ul className="mt-4 flex flex-col gap-2 text-sm text-synergy-dark-grey">
        {points.map((point) => (
          <li key={point} lang="de" className="flex gap-2">
            <Check
              className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700"
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">{point}</span>
          </li>
        ))}
        <li className="flex gap-2">
          <Check
            className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700"
            aria-hidden="true"
          />
          <span>{persons}</span>
        </li>
        {base !== null &&
          person !== null &&
          person > 0 &&
          plan.limits.users !== null && (
            <li className="ps-6 text-gray-600">
              {t("morePerson", { amount: money(person), per })}
            </li>
          )}
      </ul>
      <div className="mt-auto pt-6">
        <Link
          href={canSignUp ? SIGN_UP : CONTACT}
          className={buttonClasses("primary", "w-full")}
        >
          {t(canSignUp ? "signUp" : "ask")}
          <span className="sr-only">: {plan.name}</span>
        </Link>
      </div>
    </li>
  );
};

const Yes = ({ is, t }: { is: boolean; t: T }) => (
  <>
    {is ? (
      <Check className="mx-auto h-5 w-5 text-cyan-700" aria-hidden="true" />
    ) : (
      <Minus className="mx-auto h-5 w-5 text-gray-400" aria-hidden="true" />
    )}
    <span className="sr-only">{t(is ? "compare.yes" : "compare.no")}</span>
  </>
);

/** Every plan next to the others; slides to the side on a phone. */
const Comparison = ({
  plans,
  pricing: { differences },
  t,
}: {
  plans: readonly PublicPlan[];
  pricing: Pricing;
  t: T;
}) => {
  const amount = (value: number | null, text = (n: number) => `${n}`) =>
    value === null ? t("compare.unlimited") : text(value);
  const rows: {
    key: string;
    name: string;
    isGerman?: true;
    cell: (plan: PublicPlan) => React.ReactNode;
  }[] = [
    {
      key: "users",
      name: t("compare.users"),
      cell: ({ limits }) => amount(limits.users),
    },
    {
      key: "projects",
      name: t("compare.projects"),
      cell: ({ limits }) => amount(limits.projects),
    },
    {
      key: "storage",
      name: t("compare.storage"),
      cell: ({ limits }) => amount(limits.storage, (n) => `${n} GB`),
    },
    {
      key: "questionnaires",
      name: t("compare.questionnaires"),
      cell: ({ limits }) => amount(limits.questionnaires),
    },
    // Only worth a line if there is a limit at all.
    ...(plans.some(({ limits }) => limits.assistant !== null)
      ? [
          {
            key: "assistant",
            name: t("compare.assistant"),
            cell: ({ limits }: PublicPlan) =>
              amount(limits.assistant, (n) => t("compare.dollars", { n })),
          },
        ]
      : []),
    {
      key: "ownDomain",
      name: t("compare.ownDomain"),
      cell: ({ limits }) => <Yes is={limits.ownDomain} t={t} />,
    },
    {
      key: "singleSignOn",
      name: t("compare.singleSignOn"),
      cell: ({ limits }) => <Yes is={limits.singleSignOn} t={t} />,
    },
    ...differences
      .filter(({ planIds }) => {
        const having = plans.filter(({ id }) => planIds.includes(id)).length;
        return having > 0 && having < plans.length;
      })
      .map(({ key, name, planIds }) => ({
        key,
        name,
        isGerman: true as const,
        cell: ({ id }: PublicPlan) => <Yes is={planIds.includes(id)} t={t} />,
      })),
  ];
  return (
    <section aria-labelledby="vergleich">
      <h2
        id="vergleich"
        className="mb-4 text-center text-2xl font-black text-synergy-dark-grey"
      >
        {t("compare.title")}
      </h2>
      {/* Reachable with the keyboard, so that it can be moved. */}
      <div
        role="region"
        aria-labelledby="vergleich"
        tabIndex={0}
        className={`overflow-x-auto rounded-2xl border border-synergy-light-grey bg-white ${focusRing}`}
      >
        <table className="w-full min-w-max border-collapse text-sm text-synergy-dark-grey">
          <thead>
            <tr className="border-b border-synergy-light-grey">
              <td className="sticky left-0 bg-white p-3" />
              {plans.map(({ id, name }) => (
                <th
                  key={id}
                  scope="col"
                  lang="de"
                  className="max-w-[10rem] break-words p-3 text-center font-bold"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, name, isGerman, cell }) => (
              <tr
                key={key}
                className="border-b border-synergy-light-grey last:border-0"
              >
                <th
                  scope="row"
                  lang={isGerman ? "de" : undefined}
                  className="sticky left-0 max-w-[9.5rem] bg-white p-3 text-left font-medium sm:max-w-xs"
                >
                  {name}
                </th>
                {plans.map((plan) => (
                  <td key={plan.id} className="p-3 text-center">
                    {cell(plan)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const Questions = () => {
  const t = useTranslations("LandingPage.Pricing");
  const messages = useMessages() as {
    LandingPage?: { Pricing?: { questions?: { q: string; a: string }[] } };
  };
  const questions = messages.LandingPage?.Pricing?.questions ?? [];
  return (
    <section className="mx-auto w-full max-w-3xl">
      <h2 className="mb-4 text-center text-2xl font-black text-synergy-dark-grey">
        {t("questionsTitle")}
      </h2>
      <ul className="divide-y divide-synergy-light-grey rounded-2xl border border-synergy-light-grey bg-white">
        {questions.map(({ q, a }) => (
          <li key={q}>
            <details className="group px-5 py-2">
              <summary
                className={`flex min-h-[44px] cursor-pointer items-center py-2 font-bold text-synergy-dark-grey ${focusRing}`}
              >
                {q}
              </summary>
              <p className="pb-3 text-synergy-dark-grey">{a}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PricingPage;

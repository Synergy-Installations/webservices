"use client";

import { clsx } from "clsx";
import { ChevronDown } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import {
  evaluatePlan,
  paybackYears,
  sizeLimits,
  sumOfYears,
  YEARS,
} from "@com.synergy/frontend-backend-dashboard/pvEnergy";
import {
  customerTypeOf,
  PV_CUSTOMER_TYPES,
  PV_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  PV_ASSUMPTION_KEYS,
  type ShownPvOptions,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { CostBars, Meter, MonthChart } from "./charts";
import {
  checkboxClass,
  ChoiceCards,
  ChoicePills,
  Notice,
  NumberField,
  primaryButton,
  SliderField,
  usePvFormats,
  usePvTexts,
} from "./fields";
import { usePvSetup } from "./setup";
import type { StepProps } from "./steps";
import { useGuidePrices } from "./useGuidePrices";

/** The span besides the first year for which the power costs are compared. */
const COST_YEARS = 15;

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className="mt-10">
    <h3 className="mb-4 text-xl font-black text-synergy-dark-grey">{title}</h3>
    {children}
  </section>
);

export const ResultStep = ({
  plan,
  onChange,
  onDone,
  doneLabel,
}: StepProps & { onDone: () => void; doneLabel: string }) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const result = useMemo(() => evaluatePlan(plan), [plan]);
  const { result: offer, loading, failed } = useGuidePrices(plan);
  const { options, isNarrow } = usePvSetup();
  const { own } = plan;

  if (!result) {
    return (
      <div className="mt-8">
        <Notice>{t("price.reasons.noArea")}</Notice>
      </div>
    );
  }

  const { size, year, costWithout, costWith, savings } = result;
  const limits = sizeLimits(plan);
  const customer = customerTypeOf(plan);
  const prices = offer?.status === "ok" ? offer.prices : [];
  const chosen =
    prices.find(({ system }) => system === plan.system) ?? prices[0];
  const reason = failed
    ? "error"
    : offer?.status === "personal"
      ? offer.reason
      : null;
  const rangeOf = ({ from, to }: { from: number; to: number }): string =>
    from === to
      ? formats.euro(from)
      : t("price.range", { from: formats.euro(from), to: formats.euro(to) });
  const vat = (): string => {
    if (offer?.status === "ok" && offer.customerType === "company") {
      return t("price.withoutVat");
    }
    return options
      ? t("price.withVatOf", { percent: options.prices.vatPercent })
      : t("price.withVat");
  };
  const without =
    offer?.status === "ok" && offer.without
      ? t("price.without", { names: offer.without.join(", ") })
      : null;
  const storageSizes = own?.storageSizes ?? [];
  const extras = options?.extras ?? [];
  const method = (t.raw("method.items") as string[]).slice();
  if (own?.yieldKwh) {
    // The first line is about our own value.
    method[0] = t("method.yield", { value: formats.number(own.yieldKwh) });
  }
  if (own?.ownUsePercent) {
    method.unshift(
      t("method.ownUse", { value: formats.number(own.ownUsePercent) })
    );
  }

  const payback = (): string => {
    const after = (price: number) =>
      paybackYears(savings, Math.max(0, price - plan.subsidyEur));
    const first = after(chosen.from);
    const last = after(chosen.to);
    if (first === null) return t("price.paybackLate", { years: YEARS });
    const from = formats.number(first);
    if (last === null) return t("price.paybackFrom", { from });
    const to = formats.number(last);
    return from === to
      ? t("price.paybackSame", { years: to })
      : t("price.payback", { from, to });
  };

  const energy = [
    ["production", year.production],
    ["consumption", year.consumption],
    ["bought", year.bought],
    ["sold", year.sold],
  ] as const;

  return (
    <div
      className={clsx(
        "mt-8 grid items-start gap-8",
        !isNarrow && "lg:grid-cols-[minmax(0,1fr)_21rem]"
      )}
    >
      <aside
        className={clsx(
          "rounded-3xl bg-synergy-dark-grey p-6 text-white",
          isNarrow ? "min-w-0" : "lg:sticky lg:top-28 lg:order-last"
        )}
      >
        <h3 className="text-xl font-black uppercase tracking-wide">
          {t("result.system")}
        </h3>
        <div className="mt-5 space-y-4">
          <SliderField
            tone="dark"
            label={t("result.power")}
            value={size.kwp}
            display={t("units.kwp", { value: formats.number(size.kwp, 1) })}
            min={limits.kwp < 2 ? 0.1 : 1}
            max={limits.kwp}
            step={0.1}
            onChange={(kwp) => onChange({ size: { ...size, kwp } })}
          />
          {storageSizes.length === 0 && (
            <SliderField
              tone="dark"
              label={t("result.storage")}
              value={size.storageKwh}
              display={t("units.kwh", {
                value: formats.number(size.storageKwh),
              })}
              min={0}
              max={limits.storageKwh}
              step={1}
              onChange={(storageKwh) =>
                onChange({ size: { ...size, storageKwh } })
              }
            />
          )}
          {storageSizes.length > 1 && (
            <div>
              <p className="mb-2 text-sm font-semibold">
                {t("result.storage")}
              </p>
              <ChoicePills
                tone="dark"
                label={t("result.storage")}
                choices={storageSizes.map((kwh) => ({
                  value: String(kwh),
                  title: kwh
                    ? t("units.kwh", { value: formats.number(kwh, 1) })
                    : t("result.noStorage"),
                }))}
                value={String(size.storageKwh)}
                onChange={(kwh) =>
                  onChange({ size: { ...size, storageKwh: Number(kwh) } })
                }
              />
            </div>
          )}
        </div>
        {plan.size ? (
          <button
            type="button"
            onClick={() => onChange({ size: null })}
            className="mt-2 rounded text-sm font-bold underline decoration-synergy-light-blue decoration-2 underline-offset-4 hover:decoration-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/60"
          >
            {t("result.useSuggestion")}
          </button>
        ) : (
          <p className="mt-2 text-sm text-white/75">{t("result.suggestion")}</p>
        )}

        <div
          aria-live="polite"
          className={clsx(
            "mt-5 border-t border-white/20 pt-5 transition-opacity",
            loading && "opacity-50"
          )}
        >
          <p className="text-sm font-semibold text-white/80">
            {t("price.title")}
          </p>
          {chosen ? (
            <>
              <p className="mt-1 text-2xl font-black leading-tight">
                {rangeOf(chosen)}
              </p>
              <p className="mt-1 text-sm text-white/75">
                {chosen.system}, {vat()}
              </p>
              {without && <p className="mt-2 text-sm">{without}</p>}
              <p className="mt-3 font-bold">{payback()}</p>
            </>
          ) : reason ? (
            <>
              <p className="mt-1 text-xl font-black leading-tight">
                {t("price.personal")}
              </p>
              <p className="mt-2 text-sm text-white/75">
                {t(`price.reasons.${reason}`)}
              </p>
            </>
          ) : (
            <p className="mt-1 text-white/75">{t("price.loading")}</p>
          )}
          {chosen && (
            <p className="mt-3 text-xs text-white/75">{t("price.note")}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onDone}
          className={clsx(primaryButton, "mt-5 w-full")}
        >
          {doneLabel}
        </button>
      </aside>

      <div className="min-w-0 [&>section:first-of-type]:mt-0">
        <section>
          <div className="grid gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
            <Meter
              label={t("result.autarky")}
              text={t("result.autarkyText")}
              share={year.autarky}
            />
            <Meter
              label={t("result.ownUse")}
              text={t("result.ownUseText")}
              share={year.ownUse}
            />
          </div>
          <dl className="mt-4 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-x-4 gap-y-4 rounded-2xl bg-synergy-light-grey/40 p-4 sm:p-5 xl:grid-cols-[repeat(4,minmax(0,1fr))]">
            {energy.map(([key, value]) => (
              <div key={key} className="flex flex-col">
                <dt className="text-sm text-synergy-dark-grey/75">
                  {t(`result.${key}`)}
                </dt>
                <dd className="text-xl font-black text-synergy-dark-grey">
                  {formats.number(value)}{" "}
                  <span className="block text-xs font-medium text-synergy-dark-grey/75">
                    {t("result.perYear")}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {own && extras.length > 0 && (
          <Section title={t("result.extras")}>
            <ul className="space-y-3">
              {extras.map(({ key, name, text }) => {
                const isChosen = own.extras.some((extra) => extra.key === key);
                return (
                  <li key={key}>
                    <label
                      className={clsx(
                        "flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4",
                        isChosen
                          ? "border-synergy-light-blue bg-synergy-light-blue/10"
                          : "border-synergy-light-grey hover:border-synergy-light-blue/60"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={isChosen}
                        onChange={() =>
                          onChange({
                            own: {
                              ...own,
                              extras: isChosen
                                ? own.extras.filter(
                                    (extra) => extra.key !== key
                                  )
                                : [...own.extras, { key, name }],
                            },
                          })
                        }
                        className={clsx(checkboxClass, "mt-0.5 h-5 w-5")}
                      />
                      <span className="min-w-0 text-synergy-dark-grey">
                        <span className="block break-words font-bold">
                          {name}
                        </span>
                        {text && <span className="block text-sm">{text}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        <Section title={t("price.title")}>
          <p className="mb-2 text-sm font-semibold text-synergy-dark-grey">
            {t("price.customer")}
          </p>
          <ChoicePills
            label={t("price.customer")}
            choices={PV_CUSTOMER_TYPES.map((value) => ({
              value,
              title: t(`price.${value}`),
            }))}
            value={customer}
            onChange={(customerType) => onChange({ customerType })}
          />
          {chosen && offer?.status === "ok" ? (
            <div
              className={clsx("transition-opacity", loading && "opacity-50")}
            >
              <p className="mb-2 mt-5 text-sm font-semibold text-synergy-dark-grey">
                {t("price.system")}
              </p>
              <ChoiceCards
                className="sm:grid-cols-[repeat(3,minmax(0,1fr))]"
                choices={prices.map((price) => ({
                  value: price.system,
                  title: price.system,
                  text: rangeOf(price),
                }))}
                value={chosen.system}
                onChange={(system) => onChange({ system })}
              />
              <p className="mt-3 text-sm text-synergy-dark-grey/75">
                {t("price.note")}{" "}
                {t("price.stand", {
                  date: offer.stand.split("-").reverse().join("."),
                })}
                .{without && ` ${without}`}
              </p>
              <div className="mt-5 max-w-sm">
                <NumberField
                  label={t("price.subsidy")}
                  hint={t("price.subsidyHint")}
                  unit="€"
                  value={plan.subsidyEur || null}
                  max={PV_LIMITS.subsidyEur}
                  onChange={(value) => onChange({ subsidyEur: value ?? 0 })}
                />
              </div>
            </div>
          ) : (
            reason && (
              <p className="mt-4 rounded-2xl bg-synergy-light-grey/40 p-4 text-synergy-dark-grey sm:p-5">
                <span className="block font-bold">{t("price.personal")}</span>
                {t(`price.reasons.${reason}`)}
              </p>
            )
          )}
        </Section>

        <Section title={t("costs.title")}>
          <div className="grid gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
            <CostBars
              title={t("costs.first")}
              step={10}
              without={costWithout[0]}
              with={costWith[0]}
            />
            <CostBars
              title={t("costs.years", { years: COST_YEARS })}
              step={100}
              without={sumOfYears(costWithout, COST_YEARS)}
              with={sumOfYears(costWith, COST_YEARS)}
            />
          </div>
          <details className="group mt-4 rounded-2xl bg-synergy-light-grey/40 p-4 sm:p-5">
            <Summary>{t("costs.assumptions")}</Summary>
            <div className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
              <SliderField
                label={t("costs.purchase")}
                value={plan.purchaseCt}
                display={t("units.cent", {
                  value: formats.number(plan.purchaseCt, 1),
                })}
                {...PV_LIMITS.purchaseCt}
                step={0.5}
                onChange={(purchaseCt) => onChange({ purchaseCt })}
              />
              <SliderField
                label={t("costs.feedIn")}
                value={plan.feedInCt}
                display={t("units.cent", {
                  value: formats.number(plan.feedInCt, 1),
                })}
                {...PV_LIMITS.feedInCt}
                step={0.5}
                onChange={(feedInCt) => onChange({ feedInCt })}
              />
              <SliderField
                label={t("costs.rise")}
                value={plan.risePercent}
                display={t("costs.risePerYear", {
                  value: formats.number(plan.risePercent, 1),
                })}
                {...PV_LIMITS.risePercent}
                step={0.5}
                onChange={(risePercent) => onChange({ risePercent })}
              />
            </div>
            {options && <Basis assumptions={options.assumptions} />}
          </details>
        </Section>

        <Section title={t("months.title")}>
          <MonthChart months={year.months} />
        </Section>

        <details className="group mt-10 rounded-2xl bg-synergy-light-grey/40 p-4 sm:p-5">
          <Summary>{t("method.title")}</Summary>
          <ul className="mt-3 ml-5 list-disc space-y-1.5 text-sm text-synergy-dark-grey marker:text-synergy-light-blue">
            {method.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
};

/** Where the numbers of the company come from. */
const Basis = ({ assumptions }: Pick<ShownPvOptions, "assumptions">) => {
  const t = usePvTexts();
  const names = {
    purchaseCt: t("costs.purchase"),
    feedInCt: t("costs.feedIn"),
    risePercent: t("costs.rise"),
    ownUsePercent: t("result.ownUse"),
    yieldKwh: t("summary.labels.production"),
  };
  const lines = PV_ASSUMPTION_KEYS.flatMap((key) => {
    const basis = assumptions[key];
    if (!basis) return [];
    return [
      t(basis.assumed ? "costs.basisAssumed" : "costs.basis", {
        name: names[key],
        source: basis.source,
        date: basis.asOf.split("-").reverse().join("."),
      }),
    ];
  });
  return lines.length ? (
    <ul className="mt-4 space-y-1 text-sm text-synergy-dark-grey">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  ) : null;
};

const Summary = ({ children }: { children: ReactNode }) => (
  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded font-bold text-synergy-dark-grey focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/40 [&::-webkit-details-marker]:hidden">
    {children}
    <ChevronDown
      aria-hidden="true"
      className="h-5 w-5 shrink-0 text-synergy-light-blue transition-transform group-open:rotate-180"
    />
  </summary>
);

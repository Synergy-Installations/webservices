"use client";

import { clsx } from "clsx";
import { ArrowLeft, ArrowRight, Check, RotateCcw } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  fitPlan,
  newPlan,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import type { PvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  planRows,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { BuildingStep } from "./BuildingStep";
import { ConsumptionStep } from "./ConsumptionStep";
import {
  Notice,
  primaryButton,
  secondaryButton,
  SliderStyles,
  usePvFormats,
  usePvTexts,
} from "./fields";
import { ResultStep } from "./ResultStep";
import { RoofStep } from "./RoofStep";
import { hasMap, usePvSetup } from "./setup";
import { missingIn, PV_STEPS, type PvStep } from "./steps";

/** What has been entered so far, in lines. */
const PlanSummary = ({
  plan,
  onRestart,
}: {
  plan: PvPlan;
  onRestart: () => void;
}) => {
  const t = usePvTexts();
  const rows = planRows(plan, t as Translate, usePvFormats());
  return (
    <div className="rounded-3xl bg-synergy-dark-grey p-6 text-white">
      <h3 className="text-xl font-black uppercase tracking-wide">
        {t("summary.title")}
      </h3>
      {rows.length > 0 ? (
        <>
          <dl className="mt-4 space-y-3 text-sm">
            {rows.map(({ key, label, value }) => (
              <div key={key}>
                <dt className="font-semibold text-white/75">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            onClick={onRestart}
            className="mt-5 inline-flex items-center gap-2 rounded text-sm font-semibold text-white/80 hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/60"
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
            {t("nav.restart")}
          </button>
        </>
      ) : (
        <p className="mt-3 text-sm text-white/75">{t("summary.empty")}</p>
      )}
    </div>
  );
};

/**
 * The PV-Konfigurator with its steps. On the page the last step is the contact
 * form (`contact`); inside a questionnaire there is none, and the finished
 * plan is handed over with `onApply`.
 */
export const PvConfigurator = ({
  plan,
  onPlan,
  step,
  onStep,
  contact,
  onApply,
}: {
  plan: PvPlan;
  onPlan: (plan: PvPlan) => void;
  step: PvStep;
  onStep: (step: PvStep) => void;
  contact?: ReactNode;
  onApply?: () => void;
}) => {
  const t = usePvTexts();
  const { options, isNarrow, onShow } = usePvSetup();
  const titleId = useId();
  const frame = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [missing, setMissing] = useState<string | null>(null);

  const steps = PV_STEPS.filter((name) => name !== "contact" || contact);
  // A plan from the page can be at "contact", which a questionnaire has not.
  const index = steps.includes(step) ? steps.indexOf(step) : steps.length - 1;
  const current = steps[index];

  // A new step starts at its top, and screen readers hear its title.
  const before = useRef(current);
  useEffect(() => {
    if (before.current === current) return;
    before.current = current;
    frame.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
    if (frame.current) onShow?.(frame.current);
  }, [current, onShow]);

  const change = (changes: Partial<PvPlan>): void => {
    setMissing(null);
    const next = { ...plan, ...changes };
    onPlan(options ? fitPlan(next, options) : next);
  };

  /** Goes to a step, or to the first one before it that is not complete. */
  const goTo = (target: PvStep): void => {
    const gap = steps
      .slice(0, steps.indexOf(target))
      .find((name) => missingIn(name, plan) !== null);
    setMissing(gap ? missingIn(gap, plan) : null);
    onStep(gap ?? target);
  };

  const finish = (): void => {
    if (contact) goTo("contact");
    else onApply?.();
  };

  return (
    <div
      ref={frame}
      role="group"
      aria-labelledby={titleId}
      className="scroll-mt-24 md:scroll-mt-28"
    >
      <SliderStyles />
      <div
        className={clsx(
          "grid items-start gap-6",
          current !== "result" &&
            !isNarrow &&
            "lg:grid-cols-[minmax(0,1fr)_20rem]"
        )}
      >
        <div className="min-w-0 rounded-3xl border-2 border-synergy-light-blue bg-white shadow-xl">
          <nav
            aria-label={t("nav.label")}
            className="rounded-t-[1.35rem] bg-synergy-dark-grey px-4 py-4 text-white sm:px-8"
          >
            <p className="flex items-baseline justify-between gap-3 text-sm font-semibold sm:hidden">
              <span className="text-white/75">
                {t("nav.progress", { step: index + 1, count: steps.length })}
              </span>
              <span className="font-black uppercase tracking-wide">
                {t(`steps.${current}`)}
              </span>
            </p>
            <ol className="mt-1 flex gap-1.5 sm:mt-0 sm:gap-4">
              {steps.map((name, position) => {
                const done = position < index;
                const active = position === index;
                return (
                  <li key={name} className="min-w-0 grow basis-0 sm:basis-auto">
                    <button
                      type="button"
                      aria-current={active ? "step" : undefined}
                      aria-label={t(`steps.${name}`)}
                      onClick={() => goTo(name)}
                      className="group flex w-full items-center gap-2.5 rounded py-2 text-left sm:py-1 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue/60"
                    >
                      <span
                        aria-hidden="true"
                        className={clsx(
                          "hidden h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-black sm:flex",
                          active || done
                            ? "bg-synergy-light-blue text-white"
                            : "border-2 border-white/30 text-white/75 group-hover:border-white"
                        )}
                      >
                        {done ? <Check className="h-4 w-4" /> : position + 1}
                      </span>
                      <span
                        aria-hidden="true"
                        className={clsx(
                          "hidden truncate text-sm md:block",
                          active
                            ? "font-black"
                            : "font-semibold text-white/75 group-hover:text-white"
                        )}
                      >
                        {t(`steps.${name}`)}
                      </span>
                      <span
                        aria-hidden="true"
                        className={clsx(
                          "block h-1.5 w-full rounded-full sm:hidden",
                          active || done
                            ? "bg-synergy-light-blue"
                            : "bg-white/25"
                        )}
                      />
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="relative p-4 sm:p-8">
            <h2
              ref={heading}
              id={titleId}
              tabIndex={-1}
              className="text-2xl font-black uppercase tracking-wide text-synergy-dark-grey focus:outline-none md:text-3xl"
            >
              {t(`${current}.title`)}
            </h2>
            <p className="mt-2 max-w-2xl text-synergy-dark-grey">
              {t(
                current === "roof" && !hasMap(plan) && !options?.texts.roof
                  ? "roof.introNoMap"
                  : `${current}.intro`
              )}
            </p>

            {current === "building" && (
              <BuildingStep plan={plan} onChange={change} />
            )}
            {current === "consumption" && (
              <ConsumptionStep plan={plan} onChange={change} />
            )}
            {current === "roof" && <RoofStep plan={plan} onChange={change} />}
            {current === "result" && (
              <ResultStep
                plan={plan}
                onChange={change}
                onDone={finish}
                doneLabel={t(contact ? "nav.toContact" : "nav.apply")}
              />
            )}
            {current === "contact" && contact}

            {missing && (
              <div className="mt-8">
                <Notice>{t(missing)}</Notice>
              </div>
            )}
            <div className="mt-8 flex flex-wrap justify-between gap-3 border-t-2 border-synergy-light-grey pt-6">
              {index > 0 ? (
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => goTo(steps[index - 1])}
                >
                  <ArrowLeft aria-hidden="true" className="h-5 w-5" />
                  {t("nav.back")}
                </button>
              ) : (
                <span />
              )}
              {index < PV_STEPS.indexOf("result") && (
                <button
                  type="button"
                  className={primaryButton}
                  onClick={() => goTo(steps[index + 1])}
                >
                  {t("nav.next")}
                  <ArrowRight aria-hidden="true" className="h-5 w-5" />
                </button>
              )}
              {current === "result" && (
                <button
                  type="button"
                  className={primaryButton}
                  onClick={finish}
                >
                  {t(contact ? "nav.toContact" : "nav.apply")}
                </button>
              )}
            </div>
          </div>
        </div>

        {current !== "result" && !isNarrow && (
          <aside
            className={clsx(
              "lg:sticky lg:top-28 lg:block",
              current !== "contact" && "hidden"
            )}
          >
            <PlanSummary
              plan={plan}
              onRestart={() => {
                setMissing(null);
                onPlan(newPlan(options));
                onStep("building");
              }}
            />
          </aside>
        )}
      </div>
    </div>
  );
};

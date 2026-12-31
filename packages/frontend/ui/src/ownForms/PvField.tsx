"use client";

import { clsx } from "clsx";
import { PencilRuler, Trash2, X } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type FormLanguage,
  type FormWords,
  localeOf,
} from "@com.synergy/frontend-backend-dashboard/forms/texts";
import {
  fitPlan,
  newPlan,
  type ShownPvOptions,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { evaluatePlan } from "@com.synergy/frontend-backend-dashboard/pvEnergy";
import {
  parsePvPlan,
  type PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  planRows,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import {
  primaryButton,
  secondaryButton,
  usePvFormats,
  usePvTexts,
} from "../pvConfigurator/fields";
import { PvConfigurator } from "../pvConfigurator/PvConfigurator";
import {
  type PvSetup,
  PvSetupProvider,
  usePvSetup,
} from "../pvConfigurator/setup";
import type { PvStep } from "../pvConfigurator/steps";
import type { PvServer } from "./pvServer";

/**
 * The PV-Konfigurator as one question, open or folded up to what was planned.
 * Every change is an answer at once, so nothing is lost on „Weiter“; whether
 * the plan is complete is checked like every other answer.
 */
const Planner = ({
  options,
  value,
  onChange,
  onOpen,
}: {
  options: ShownPvOptions | null;
  value: unknown;
  onChange: (value: PvPlan | null) => void;
  onOpen?: (isOpen: boolean) => void;
}) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  // Its own state: the answer is only written, areas keep their ids.
  const [own, setPlan] = useState<PvPlan | null>(() => parsePvPlan(value));
  // In the dashboard the configurator can change under the plan.
  const plan = useMemo(() => own && fitPlan(own, options), [own, options]);
  const [step, setStep] = useState<PvStep>("building");
  const [isOpen, setIsOpen] = useState(false);
  const isDone = !!plan && !!evaluatePlan(plan);

  const change = (next: PvPlan | null) => {
    setPlan(next);
    onChange(next);
  };

  // Open and folded up replace each other: go on where the other one was.
  const box = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const { onShow } = usePvSetup();
  useEffect(() => {
    if (wasOpen.current === isOpen || !box.current) return;
    wasOpen.current = isOpen;
    box.current.focus({ preventScroll: true });
    box.current.scrollIntoView({ block: "start" });
    onShow?.(box.current);
  }, [isOpen, onShow]);
  useEffect(() => {
    if (!isOpen) return undefined;
    onOpen?.(true);
    return () => onOpen?.(false);
  }, [isOpen, onOpen]);

  return (
    <div
      ref={box}
      tabIndex={-1}
      className="scroll-mt-4 focus:outline-none"
      // Enter in a field belongs to the field, not to the questionnaire.
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
        }
      }}
    >
      {isOpen && plan ? (
        <>
          <button
            type="button"
            className={clsx(secondaryButton, "mb-4")}
            onClick={() => setIsOpen(false)}
          >
            <X aria-hidden="true" className="h-5 w-5" />
            {t("embedded.close")}
          </button>
          <PvConfigurator
            plan={plan}
            onPlan={change}
            step={step}
            onStep={setStep}
            onApply={() => setIsOpen(false)}
          />
        </>
      ) : (
        <div className="rounded-2xl border-2 border-synergy-light-grey bg-white p-4 sm:p-5">
          {plan && isDone && (
            <dl className="mb-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[repeat(2,minmax(0,1fr))]">
              {planRows(plan, t as Translate, formats).map((row) => (
                <div key={row.key}>
                  <dt className="text-synergy-dark-grey/75">{row.label}</dt>
                  <dd className="font-bold text-synergy-dark-grey">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={isDone ? secondaryButton : primaryButton}
              onClick={() => {
                if (!plan) change(newPlan(options));
                if (isDone) setStep("result");
                setIsOpen(true);
              }}
            >
              <PencilRuler aria-hidden="true" className="h-5 w-5" />
              {t(plan ? "embedded.change" : "embedded.open")}
            </button>
            {plan && (
              <button
                type="button"
                className={secondaryButton}
                onClick={() => {
                  change(null);
                  setStep("building");
                }}
              >
                <Trash2 aria-hidden="true" className="h-5 w-5" />
                {t("embedded.remove")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const PvField = ({
  configurator,
  value,
  onChange,
  words,
  language,
  server,
  onShow,
  onOpen,
}: {
  /** Id of one of the company; "" is the standard one. */
  configurator: string;
  value: unknown;
  onChange: (value: unknown) => void;
  words: FormWords;
  language: FormLanguage;
  server: PvServer;
  onShow?: (element: HTMLElement) => void;
  /** It has buttons of its own to go on with. */
  onOpen?: (isOpen: boolean) => void;
}) => {
  const { configurators, texts, askPrices, isTooNarrow } = server;
  const options = configurators[configurator] ?? null;
  const setup = useMemo<PvSetup>(
    () => ({
      options,
      askPrices: (plan, signal) =>
        options?.prices.show === "none"
          ? Promise.resolve({ status: "personal", reason: "hidden" })
          : askPrices(configurator, plan, signal),
      isNarrow: true,
      onShow,
    }),
    [options, configurator, askPrices, onShow]
  );
  const messages = texts[language];
  if (!messages) return null;
  if (isTooNarrow) {
    return (
      <p className="rounded-2xl border-2 border-synergy-light-grey bg-white p-4 text-sm text-synergy-dark-grey">
        {words("pvTooNarrow")}
      </p>
    );
  }
  return (
    <NextIntlClientProvider
      locale={localeOf(language)}
      timeZone="Europe/Vienna"
      messages={messages}
    >
      <PvSetupProvider value={setup}>
        <Planner
          // Another configurator has other modules and prices.
          key={options?.key ?? ""}
          options={options}
          value={value}
          onChange={onChange}
          onOpen={onOpen}
        />
      </PvSetupProvider>
    </NextIntlClientProvider>
  );
};

export default PvField;

"use client";

import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import { PencilRuler, Trash2, X } from "lucide-react";
import { useState } from "react";
import {
  findPostalCode,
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
} from "../../../pvConfigurator/fields";
import { PvConfigurator } from "../../../pvConfigurator/PvConfigurator";
import {
  addressIn,
  applyPlan,
  planIn,
} from "../../../pvConfigurator/questionnaire";
import {
  NEW_PLAN,
  type PlanState,
  readStoredPlan,
} from "../../../pvConfigurator/useStoredPlan";

/**
 * Funnel form: the PV-Konfigurator as a voluntary help. The plan is kept on
 * `form.selected.pvPlan` and fills in the questions it answers.
 */
export const PvConfiguratorForm = ({
  questionElements,
  setQuestionElements,
  debouncedCountFormsAndSet,
  useBrowserPlan,
}: {
  questionElements: any;
  setQuestionElements: (updater: (prev: any) => any) => void;
  debouncedCountFormsAndSet?: () => void;
  /** Go on with what was planned on the page of the PV-Konfigurator. */
  useBrowserPlan: boolean;
}) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const [open, setOpen] = useState(false);
  /** What was planned in the window, also after it has been closed. */
  const [draft, setDraft] = useState<PlanState | null>(null);
  const saved = planIn(questionElements);

  const start = (): void => {
    if (!draft) {
      const postalCode = findPostalCode(addressIn(questionElements));
      setDraft(
        (saved && { plan: saved, step: "result" }) ??
          (useBrowserPlan ? readStoredPlan() : null) ?? {
            ...NEW_PLAN,
            plan: { ...NEW_PLAN.plan, postalCode },
          }
      );
    }
    setOpen(true);
  };

  const save = (plan: PvPlan | null): void => {
    setQuestionElements((elements) => applyPlan(elements, plan));
    debouncedCountFormsAndSet?.();
    setDraft(null);
    setOpen(false);
  };

  return (
    <div className="col-span-2 mb-6">
      {saved ? (
        <div className="rounded-2xl border-2 border-synergy-light-blue bg-white p-5 text-left">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[repeat(2,minmax(0,1fr))]">
            {planRows(saved, t as Translate, formats).map(
              ({ key, label, value }) => (
                <div key={key}>
                  <dt className="text-synergy-dark-grey/75">{label}</dt>
                  <dd className="font-bold text-synergy-dark-grey">{value}</dd>
                </div>
              )
            )}
          </dl>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className={secondaryButton} onClick={start}>
              <PencilRuler
                aria-hidden="true"
                className="h-5 w-5 text-synergy-light-blue"
              />
              {t("embedded.change")}
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => save(null)}
            >
              <Trash2 aria-hidden="true" className="h-5 w-5" />
              {t("embedded.remove")}
            </button>
          </div>
        </div>
      ) : (
        <div className="text-center">
          <button type="button" className={primaryButton} onClick={start}>
            <PencilRuler aria-hidden="true" className="h-5 w-5" />
            {t("embedded.open")}
          </button>
        </div>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        className="relative z-50 font-brand"
      >
        <DialogBackdrop className="fixed inset-0 bg-black/50" />
        <div className="fixed inset-0 overflow-y-auto">
          <DialogPanel className="mx-auto min-h-full max-w-6xl px-3 pb-10 pt-3 sm:px-6">
            <div className="sticky top-3 z-20 flex h-12 justify-end">
              <button
                type="button"
                aria-label={t("embedded.close")}
                onClick={() => setOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-synergy-dark-grey shadow-lg hover:bg-synergy-light-grey focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-synergy-light-blue"
              >
                <X aria-hidden="true" className="h-6 w-6" />
              </button>
            </div>
            {draft && (
              <PvConfigurator
                plan={draft.plan}
                onPlan={(plan) =>
                  setDraft((current) => ({ ...(current ?? NEW_PLAN), plan }))
                }
                step={draft.step}
                onStep={(step) =>
                  setDraft((current) => ({ ...(current ?? NEW_PLAN), step }))
                }
                onApply={() => save(draft.plan)}
              />
            )}
          </DialogPanel>
        </div>
      </Dialog>
    </div>
  );
};

export default PvConfiguratorForm;

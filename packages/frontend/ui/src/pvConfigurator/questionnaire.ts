import {
  type PlanAnswer,
  planAnswers,
  PV_PLAN_FORM,
} from "@com.synergy/frontend-backend-dashboard/pvAnswers";
import type { PvContact } from "@com.synergy/frontend-backend-dashboard/pvContact";
import {
  parsePvPlan,
  type PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  type FunnelElements,
  initFunnelState,
} from "../shared/funnel/state/funnelReducer";
import {
  applyValueToForm,
  clearFormValue,
  findFormByUid,
  findRuntimeOptionKey,
  formHasUserValue,
  formValueMatchesPrefill,
  recalculateDependentForms,
} from "../shared/funnel/utils/funnelHelpers";

/** The address where the system will stand, and the fields of the sender. */
const ADDRESS_FORM = "submit-form-textarea-address";
const CONTACT_FORMS: Record<keyof PvContact, string> = {
  name: "submit-form-name",
  email: "submit-form-email",
  phone: "submit-form-telephone",
  address: ADDRESS_FORM,
  message: "submit-form-textarea",
};

/** The message under a form tells the progress bar that it is filled in. */
const markFilled = (form: any): void => {
  form.message.type = "success";
  form.message.text = form.message.successMessage;
};
const markEmpty = (form: any): void => {
  form.message.type = "info";
  form.message.text = "";
};

/** The plan saved in a questionnaire, if there is one. */
export const planIn = (elements: FunnelElements): PvPlan | null =>
  parsePvPlan(findFormByUid(elements, PV_PLAN_FORM)?.form.selected?.pvPlan);

export const addressIn = (elements: FunnelElements): string =>
  String(
    findFormByUid(elements, ADDRESS_FORM)?.form.selected?.inputValue ?? ""
  );

/** Takes an answer of the former plan back unless somebody changed it. */
function takeBack(form: any, answer: PlanAnswer): void {
  if ("value" in answer) {
    if (formValueMatchesPrefill(form, answer.value)) clearFormValue(form);
  } else {
    const { selected } = form;
    for (const [card, fields] of Object.entries(answer.cards)) {
      const key = findRuntimeOptionKey(form, card);
      if (!key || !selected.selectedOptionsUid?.includes(key)) continue;
      const entered = Object.entries(selected.fields?.[key] ?? {}).filter(
        ([, value]) => value !== ""
      );
      const untouched =
        entered.length === Object.keys(fields).length &&
        entered.every(([field, value]) => fields[field] === value);
      if (!untouched) continue;
      selected.selectedOptionsUid = selected.selectedOptionsUid.filter(
        (uid: string) => uid !== key
      );
      selected.selectedOptions = selected.selectedOptions.filter(
        (title: string) => title !== form.options[key].title
      );
      delete selected.fields[key];
    }
  }
  if (!formHasUserValue(form)) markEmpty(form);
}

function fillIn(form: any, answer: PlanAnswer): void {
  if ("value" in answer) {
    applyValueToForm(form, answer.value);
  } else {
    applyValueToForm(form, Object.keys(answer.cards));
    for (const [card, fields] of Object.entries(answer.cards)) {
      const key = findRuntimeOptionKey(form, card);
      if (key) {
        form.selected.fields[key] = { ...form.selected.fields[key], ...fields };
      }
    }
  }
  markFilled(form);
}

/**
 * Saves a plan in the questionnaire and fills in what it answers; null takes
 * the plan out again. Changes `elements` in place (the reducer of the
 * questionnaire hands over a copy).
 */
export function applyPlan(
  elements: FunnelElements,
  plan: PvPlan | null
): FunnelElements {
  const target = findFormByUid(elements, PV_PLAN_FORM);
  if (!target) return elements;
  const former = planIn(elements);

  const each = (
    answers: PlanAnswer[],
    change: (form: any, answer: PlanAnswer) => void
  ): void =>
    answers.forEach((answer) => {
      const found = findFormByUid(elements, answer.uid);
      if (!found) return;
      change(found.form, answer);
      recalculateDependentForms(
        elements,
        found.question.uid,
        found.form.uid,
        found.form
      );
    });
  if (former) each(planAnswers(former), takeBack);
  if (plan) each(planAnswers(plan), fillIn);

  target.form.selected = { ...target.form.selected, pvPlan: plan };
  if (plan) markFilled(target.form);
  else markEmpty(target.form);
  return elements;
}

/**
 * The questionnaire of the website, filled in with the contact details and,
 * from the PV-Konfigurator, a plan: such an Anfrage looks like any other.
 */
export function questionnaireWith(
  questions: Record<string, any>,
  plan: PvPlan | null,
  contact: PvContact
): FunnelElements {
  const elements = initFunnelState({
    questionElementsRaw: questions,
    format: {
      useKey: false,
      useStrings: true,
      useSelected: false,
      useUidAsKey: false,
    },
  });
  if (plan) applyPlan(elements, plan);
  for (const [key, uid] of Object.entries(CONTACT_FORMS)) {
    const value = contact[key as keyof PvContact].trim();
    const form = findFormByUid(elements, uid)?.form;
    if (!form || !value) continue;
    applyValueToForm(form, value);
    markFilled(form);
    // The field for details is hidden in the questionnaire by default.
    form.defaultVisible = true;
  }
  return elements;
}

/**
 * Takes out what the browser remembers from the questionnaire, e.g. a wish for
 * a date typed there last week: for a form that shows all that it sends. Only
 * the contact details stay. Changes `elements` in place.
 */
export function forgetRemembered(elements: FunnelElements): FunnelElements {
  const own = Object.values(CONTACT_FORMS);
  for (const { form: forms } of Object.values<any>(elements)) {
    for (const form of Object.values<any>(forms ?? {})) {
      if (form.localStorage && !own.includes(form.uid)) clearFormValue(form);
    }
  }
  return elements;
}

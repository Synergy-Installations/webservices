import { capabilityGroup } from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

/** Team-perspective wording per capability group (customer wording otherwise). */
const TEAM_WORDING: Record<string, { title: string; description: string }> = {
  komponenten: {
    title: "Welche Komponenten kann Ihr Team montieren?",
    description:
      "Wählen Sie alle Komponenten, die Ihr Team fachgerecht montiert.",
  },
  dienstleistungen: {
    title: "Welche Dienstleistungen übernimmt Ihr Team?",
    description:
      "Wählen Sie alle Leistungen, die Ihr Team ausführt – Zusatzarbeiten eingeschlossen.",
  },
};

const FALLBACK_WORDING = {
  title: "Was kann Ihr Team übernehmen?",
  description: "Mehrfachauswahl möglich.",
};

/**
 * Funnel config for a Montageteam application: the customer funnel's
 * questions reduced 1:1 to the capability forms (flagged `montageCapability`,
 * e.g. Komponenten and Dienstleistungen), in funnel order, with the same
 * options. Only the wording is turned to the team's perspective; every form
 * becomes multi-select and optional, and per-card detail pop-ups, AI
 * extraction and follow-up questions are dropped — a team only says *what* it
 * can do. Re-derived from the live funnel config, so funnel changes carry over.
 */
export function buildCapabilityFunnel(
  questions: unknown,
  t: Translate = asWritten
): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [questionKey, question] of Object.entries(
    (questions ?? {}) as Record<string, any>
  )) {
    const forms = Object.entries((question?.form ?? {}) as Record<string, any>)
      .map(([formKey, form]) => [formKey, form, capabilityGroup(form, formKey)])
      .filter(([, , group]) => group !== null)
      .map(([formKey, form, group]) => {
        const wording = TEAM_WORDING[group as string] ?? FALLBACK_WORDING;
        return [
          formKey,
          {
            ...form,
            multiple: "true",
            required: "false",
            defaultVisible: "true",
            title: t(wording.title),
            description: t(wording.description),
            aiExtraction: undefined,
            options: Object.fromEntries(
              Object.entries((form?.options ?? {}) as Record<string, any>).map(
                ([optionKey, option]) => [
                  optionKey,
                  {
                    ...option,
                    fields: {},
                    additional: "false",
                    addQuestion: undefined,
                    addForm: undefined,
                  },
                ]
              )
            ),
          },
        ];
      });
    if (forms.length === 0) continue;
    out[questionKey] = {
      ...question,
      defaultVisible: "true",
      form: Object.fromEntries(forms),
    };
  }
  return out;
}

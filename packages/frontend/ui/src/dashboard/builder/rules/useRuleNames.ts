import { useGetSetupQuery } from "@com.synergy/frontend-backend-dashboard/api/builder";
import { useGetStepTemplatesQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import {
  type CustomField,
  type FieldSetup,
  readValue,
  valueText,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import type { RuleNames } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  type AdminUser,
  useGetAdminUsersQuery,
} from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import type { TemplateView } from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { useMemo } from "react";

export interface RuleChoices {
  people: { id: string; name: string }[];
  /** Of projects, without the deleted ones. */
  fields: CustomField[];
  templates: TemplateView[];
  /** Titles of all steps of the Vorlagen, each once. */
  stepTitles: string[];
  names: RuleNames;
}

const nameOf = ({ firstName, lastName, emailAddress }: AdminUser) =>
  [firstName, lastName].filter(Boolean).join(" ") || emailAddress;

/** What one can choose from in a rule, and the names for its sentence. */
export function useRuleNames(): RuleChoices {
  const { isOn } = useFeatures();
  const people = useGetAdminUsersQuery({ scope: "privileged", limit: 500 });
  const templates = useGetStepTemplatesQuery();
  const setup = useGetSetupQuery("customFields", { skip: !isOn("ownFields") });
  return useMemo(() => {
    const all = ((setup.data?.data.value as FieldSetup | undefined)?.fields ??
      []) as CustomField[];
    const byId = new Map(all.map((field) => [field.id, field]));
    const persons = (people.data?.data ?? []).map((person) => ({
      id: String(person._id),
      name: nameOf(person),
    }));
    const lists = templates.data?.data.templates ?? [];
    return {
      people: persons,
      fields: all.filter(
        ({ target, isRetired }) => target === "project" && !isRetired
      ),
      templates: lists,
      stepTitles: Array.from(
        new Set(lists.flatMap(({ steps }) => steps.map(({ title }) => title)))
      ),
      names: {
        person: (id) => persons.find((person) => person.id === id)?.name,
        field: (id) => byId.get(id)?.label,
        fieldValue: (id, value) => {
          const field = byId.get(id);
          if (!field) return undefined;
          const stored =
            field.type === "choices"
              ? [value]
              : field.type === "number"
                ? readNumber(value)
                : value;
          return valueText(field, readValue(field, stored)) || undefined;
        },
        template: (key) => lists.find((template) => template.key === key)?.name,
      },
    };
  }, [people.data, templates.data, setup.data]);
}

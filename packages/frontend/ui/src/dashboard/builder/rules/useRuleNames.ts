import { useGetStepTemplatesQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import type { CustomField } from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import type { RuleNames } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  type AdminUser,
  useGetAdminUsersQuery,
} from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import type { TemplateView } from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { useMemo } from "react";
import { useServices } from "../../services/useServices";
import { useProjectFields } from "./useProjectFields";

export interface RuleChoices {
  people: { id: string; name: string }[];
  /** Of projects, without the deleted ones. */
  fields: CustomField[];
  templates: TemplateView[];
  /** Titles of all steps of the Vorlagen, each once. */
  stepTitles: string[];
  /** „Leistungen“; none while switched off. */
  services: { key: string; name: string }[];
  names: RuleNames;
}

const nameOf = ({ firstName, lastName, emailAddress }: AdminUser) =>
  [firstName, lastName].filter(Boolean).join(" ") || emailAddress;

/** What one can choose from in a rule, and the names for its sentence. */
export function useRuleNames(): RuleChoices {
  const people = useGetAdminUsersQuery({ scope: "privileged", limit: 500 });
  const templates = useGetStepTemplatesQuery();
  const { fields, field, fieldValue } = useProjectFields();
  const services = useServices();
  return useMemo(() => {
    const persons = (people.data?.data ?? []).map((person) => ({
      id: String(person._id),
      name: nameOf(person),
    }));
    const lists = templates.data?.data.templates ?? [];
    return {
      people: persons,
      fields,
      templates: lists,
      stepTitles: Array.from(
        new Set(lists.flatMap(({ steps }) => steps.map(({ title }) => title)))
      ),
      services,
      names: {
        service: (key) => services.find((service) => service.key === key)?.name,
        person: (id) => persons.find((person) => person.id === id)?.name,
        field,
        fieldValue,
        template: (key) => lists.find((template) => template.key === key)?.name,
      },
    };
  }, [people.data, templates.data, fields, field, fieldValue, services]);
}

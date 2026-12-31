import { useGetSetupQuery } from "@com.synergy/frontend-backend-dashboard/api/builder";
import {
  type CustomField,
  type FieldSetup,
  readValue,
  valueText,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useMemo } from "react";

export interface ProjectFields {
  /** Of projects, without the deleted ones. */
  fields: CustomField[];
  /** Names for sentences, also of deleted fields. */
  field: (id: string) => string | undefined;
  fieldValue: (id: string, value: unknown) => string | undefined;
}

/** The own fields one can ask about in a rule or a Vorlage. Admins only. */
export function useProjectFields(): ProjectFields {
  const { isOn } = useFeatures();
  const { data } = useGetSetupQuery("customFields", {
    skip: !isOn("ownFields"),
  });
  return useMemo(() => {
    const all = (data?.data.value as FieldSetup | undefined)?.fields ?? [];
    const byId = new Map(all.map((field) => [field.id, field]));
    return {
      fields: all.filter(
        ({ target, isRetired }) => target === "project" && !isRetired
      ),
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
    };
  }, [data]);
}

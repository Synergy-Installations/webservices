/**
 * What of a setup leaves the company in a package, and how it goes into
 * another one without taking anything away there. Pure.
 */
import {
  featureDefinition,
  type FeatureKey,
  isFeatureKey,
} from "../platform/features";
import { isObject } from "../platform/inputs";
import type { FieldSetup } from "./customFields";
import type { RoleSetup } from "./roles";
import { type RuleSetup, rulesForOthers } from "./rules";
import type { TextSetup } from "./texts";
import { type ProcessSetup, processesForOthers } from "../processes/process";
import type { ServiceSetup } from "../services/definition";

interface Exchange {
  /** Without what is only right here. */
  out?: (value: any) => unknown;
  /** Both together. Without it the one of the package counts. */
  into?: (here: any, incoming: any) => unknown;
}

/** An address, a source, a prefix for numbers: what is written, stays. */
const isOwnWord = (key: FeatureKey, field: string) =>
  featureDefinition(key).fields?.[field]?.type === "text";

const featuresWith = (
  value: unknown,
  configOf: (key: FeatureKey, config: Record<string, unknown>) => object
) =>
  Object.fromEntries(
    Object.entries(isObject(value) ? value : {}).flatMap(([key, state]) =>
      isFeatureKey(key) && isObject(state)
        ? [
            [
              key,
              {
                ...state,
                config: configOf(
                  key,
                  isObject(state.config) ? state.config : {}
                ),
              },
            ],
          ]
        : []
    )
  );

const withoutOwnWords = (key: FeatureKey, config: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(config).filter(([field]) => !isOwnWord(key, field))
  );

/** Without what only this company has: its questionnaires and pictures. */
const servicesForOthers = ({ services }: ServiceSetup): ServiceSetup => ({
  services: services.map((service) => ({
    ...service,
    questionnaire: { ...service.questionnaire, formId: "" },
    requirements: service.requirements.map((entry) => ({
      ...entry,
      picture: "",
    })),
  })),
});

const configHere = (here: unknown, key: string) => {
  const state = isObject(here) ? here[key] : null;
  return isObject(state) && isObject(state.config) ? state.config : {};
};

export const EXCHANGE: Record<string, Exchange> = {
  features: {
    out: (value) =>
      Object.fromEntries(
        Object.entries(featuresWith(value, withoutOwnWords)).filter(
          ([key]) => !featureDefinition(key as FeatureKey).operatorOnly
        )
      ),
    into: (here, incoming) =>
      featuresWith(incoming, (key, config) => ({
        ...configHere(here, key),
        ...withoutOwnWords(key, config),
      })),
  },
  montage: {
    // Every company has its own holidays.
    out: ({ additionalNonWorkingDays: _days, ...rules }) => rules,
    into: (here, incoming) => ({
      ...here,
      ...(isObject(incoming) ? incoming : {}),
      additionalNonWorkingDays: here.additionalNonWorkingDays,
    }),
  },
  templates: {
    into: (here, incoming) => {
      const next = isObject(incoming) ? incoming : {};
      const added = Array.isArray(next.templates) ? next.templates : [];
      return {
        ...next,
        templates: [
          ...added,
          ...here.templates.filter(
            ({ key }: { key: string }) =>
              !added.some((other) => isObject(other) && other.key === key)
          ),
        ],
      };
    },
  },
  // A field that is there already keeps its values, a role its people and a
  // rule goes on running: only new ones come along.
  customFields: {
    into: (here: FieldSetup, { fields }: FieldSetup): FieldSetup => ({
      fields: [
        ...here.fields,
        ...fields.filter(({ id }) => !here.fields.some((f) => f.id === id)),
      ],
    }),
  },
  roles: {
    into: (here: RoleSetup, { roles }: RoleSetup): RoleSetup => ({
      roles: [
        ...here.roles,
        ...roles.filter(
          ({ id, name }) =>
            !here.roles.some(
              (role) =>
                role.id === id || role.name.toLowerCase() === name.toLowerCase()
            )
        ),
      ],
    }),
  },
  automations: {
    out: rulesForOthers,
    into: (here: RuleSetup, incoming: RuleSetup): RuleSetup => ({
      rules: [
        ...here.rules,
        // Again, because anybody can write such a file.
        ...rulesForOthers(incoming).rules.filter(
          ({ id }) => !here.rules.some((rule) => rule.id === id)
        ),
      ],
    }),
  },
  processes: {
    out: processesForOthers,
    into: (here: ProcessSetup, incoming: ProcessSetup): ProcessSetup => ({
      isPaused: here.isPaused,
      processes: [
        ...here.processes,
        // Again, because anybody can write such a file.
        ...processesForOthers(incoming).processes.filter(
          ({ id }) => !here.processes.some((process) => process.id === id)
        ),
      ],
    }),
  },
  services: {
    out: servicesForOthers,
    into: (here: ServiceSetup, incoming: ServiceSetup): ServiceSetup => ({
      services: [
        ...here.services,
        // Again, because anybody can write such a file.
        ...servicesForOthers(incoming).services.filter(
          ({ key, name }) =>
            !here.services.some(
              (service) =>
                service.key === key ||
                service.name.toLowerCase() === name.toLowerCase()
            )
        ),
      ],
    }),
  },
  texts: {
    into: (here: TextSetup, incoming: TextSetup): TextSetup => ({
      texts: { ...here.texts, ...incoming.texts },
    }),
  },
};

/**
 * An older version of the own fields: those that came later are put away
 * instead of deleted, because their values would go with them.
 */
export const restoredFields = (
  here: FieldSetup,
  { fields }: FieldSetup
): FieldSetup => ({
  fields: [
    ...fields,
    ...here.fields
      .filter(({ id }) => !fields.some((field) => field.id === id))
      .map((field) => ({ ...field, isRetired: true })),
  ],
});

/**
 * An older version of the services: those that came later are switched off
 * instead of deleted, because projects may have them.
 */
export const restoredServices = (
  here: ServiceSetup,
  { services }: ServiceSetup
): ServiceSetup => ({
  services: [
    ...services,
    ...here.services
      .filter(({ key }) => !services.some((service) => service.key === key))
      .map((service) => ({ ...service, isOn: false })),
  ],
});

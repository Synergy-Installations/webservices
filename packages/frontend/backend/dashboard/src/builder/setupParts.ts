/**
 * The parts a company sets up for itself, with their readers and checks.
 * Pure, for the server and the browser. A new part is one entry here: then
 * it is stored, checked, logged, kept in „Verlauf“ and taken along in the
 * package for other companies.
 */
import {
  noticeStandardChanges,
  type NoticeStandards,
  readNoticeStandards,
} from "../daily/notices";
import {
  type FormSettings,
  formSettingChanges,
  parseFormSettings,
  readFormSettings,
} from "../forms/formSettings";
import type { Translate } from "../language/translate";
import type { FeatureKey, NamedChange } from "../platform/features";
import {
  parseProcessSetup,
  processChanges,
  type ProcessSetup,
  readProcessSetup,
} from "../processes/process";
import {
  parseServiceSetup,
  serviceChanges,
  type ServiceSetup,
} from "../services/definition";
import { readServiceSetup } from "../services/shipped";
import {
  parseTourSetup,
  readTourSetup,
  type TourSetup,
  tourSetupChanges,
} from "../tour/setup";
import {
  type AssistantText,
  assistantTextChanges,
  parseAssistantText,
  readAssistantText,
} from "./assistantText";
import {
  fieldChanges,
  type FieldSetup,
  parseFieldSetup,
  readFieldSetup,
} from "./customFields";
import {
  type FeatureStandards,
  featureStandardChanges,
  parseFeatureStandards,
  readFeatureStandards,
} from "./featureStandards";
import {
  menuChanges,
  type MenuSetup,
  parseMenuSetup,
  readMenuSetup,
} from "./lists";
import {
  type OwnRole,
  parseRoleSetup,
  readRoleSetup,
  roleChanges,
  type RoleSetup,
} from "./roles";
import {
  parseRuleSetup,
  readRuleSetup,
  ruleChanges,
  type RuleSetup,
} from "./rules";
import {
  parseStarterSetup,
  readStarterSetup,
  starterChanges,
  type StarterSetup,
} from "./setupPackage";
import {
  parseTextSetup,
  readTextSetup,
  textChanges,
  type TextSetup,
} from "./texts";

export interface SetupValues {
  /** Only of the operator: what other companies start with. */
  standards: FeatureStandards;
  menu: MenuSetup;
  services: ServiceSetup;
  customFields: FieldSetup;
  roles: RoleSetup;
  texts: TextSetup;
  automations: RuleSetup;
  processes: ProcessSetup;
  assistant: AssistantText;
  /** Websites and data protection page for own questionnaires. */
  forms: FormSettings;
  notices: NoticeStandards;
  /** Word of welcome and hidden chapters of the „Rundgang“. */
  tour: TourSetup;
  /** Only of the operator. */
  starter: StarterSetup;
}
export type SetupPart = keyof SetupValues;

export interface StoredSetup<P extends SetupPart = SetupPart> {
  value: SetupValues[P];
  /** 0: nothing stored yet. */
  version: number;
}

export type SetupErrors = Record<string, string>;

export interface SetupDefinition<T> {
  name: string;
  /** Has to be switched on to change it; null: no switch. */
  feature: FeatureKey | null;
  /** Goes along when a setup is taken to another company. */
  inPackage: boolean;
  /** Tolerant: what no longer fits is left out. Never throws. */
  read: (stored: unknown) => T;
  /** Strict, for what a page sends. */
  parse: (body: unknown) => { value: T } | { errors: SetupErrors };
  /**
   * What changed, ready to read. `roles`: names for who sees what. Without
   * `t` in German, as it is stored.
   */
  changes: (
    before: T,
    after: T,
    roles: readonly OwnRole[],
    t?: Translate
  ) => NamedChange[];
}

export const SETUP_PARTS: {
  [P in SetupPart]: SetupDefinition<SetupValues[P]>;
} = {
  standards: {
    name: "Standards für Firmen",
    feature: "companies",
    inPackage: false,
    read: readFeatureStandards,
    parse: parseFeatureStandards,
    changes: featureStandardChanges,
  },
  menu: {
    name: "Menü und Startseite",
    feature: "menuEditor",
    inPackage: true,
    read: readMenuSetup,
    parse: parseMenuSetup,
    changes: menuChanges,
  },
  services: {
    name: "Leistungen",
    feature: "services",
    inPackage: true,
    read: readServiceSetup,
    parse: parseServiceSetup,
    changes: serviceChanges,
  },
  customFields: {
    name: "Eigene Felder",
    feature: "ownFields",
    inPackage: true,
    read: readFieldSetup,
    parse: parseFieldSetup,
    changes: (before, after, _roles, t) => fieldChanges(before, after, t),
  },
  roles: {
    name: "Rollen",
    feature: "ownRoles",
    inPackage: true,
    read: readRoleSetup,
    parse: parseRoleSetup,
    changes: (before, after, _roles, t) => roleChanges(before, after, t),
  },
  texts: {
    name: "Texte",
    feature: "mailTexts",
    inPackage: true,
    read: readTextSetup,
    parse: parseTextSetup,
    changes: textChanges,
  },
  automations: {
    name: "Regeln",
    feature: "automations",
    inPackage: true,
    read: readRuleSetup,
    parse: parseRuleSetup,
    changes: (before, after, _roles, t) => ruleChanges(before, after, t),
  },
  processes: {
    name: "Abläufe",
    feature: "processes",
    inPackage: true,
    read: readProcessSetup,
    parse: parseProcessSetup,
    changes: (before, after, _roles, t) => processChanges(before, after, t),
  },
  assistant: {
    name: "Wissen für den Assistenten",
    feature: "assistantKnowledge",
    // About this company only.
    inPackage: false,
    read: readAssistantText,
    parse: parseAssistantText,
    changes: assistantTextChanges,
  },
  forms: {
    name: "Fragebögen: Websites und Datenschutz",
    feature: "questionnaires",
    // Addresses of this company only.
    inPackage: false,
    read: readFormSettings,
    parse: parseFormSettings,
    changes: formSettingChanges,
  },
  notices: {
    name: "Mitteilungen",
    feature: "notificationCenter",
    inPackage: true,
    read: readNoticeStandards,
    parse: (body) => ({ value: readNoticeStandards(body) }),
    changes: (before, after, _roles, t) =>
      noticeStandardChanges(before, after, t),
  },
  tour: {
    name: "Rundgang",
    feature: "tour",
    // The word of welcome is about this company only.
    inPackage: false,
    read: readTourSetup,
    parse: parseTourSetup,
    changes: (before, after, _roles, t) => tourSetupChanges(before, after, t),
  },
  starter: {
    name: "Startpaket für Firmen",
    feature: "companies",
    inPackage: false,
    read: readStarterSetup,
    parse: parseStarterSetup,
    changes: starterChanges,
  },
};

export const SETUP_PART_KEYS = Object.keys(SETUP_PARTS) as SetupPart[];

/** They have routes of their own under operator/. */
export const isOperatorPart = (part: SetupPart): boolean =>
  part === "standards" || part === "starter";

export const isSetupPart = (value: unknown): value is SetupPart =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(SETUP_PARTS, value);

export const readSetup = <P extends SetupPart>(
  part: P,
  stored: unknown
): SetupValues[P] => SETUP_PARTS[part].read(stored);

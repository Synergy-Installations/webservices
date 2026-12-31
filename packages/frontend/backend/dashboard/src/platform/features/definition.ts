/**
 * How a function of the platform is described (see ../features.ts). One file
 * per area next to this one, so that two people can work on two areas without
 * touching the same file.
 */

interface FieldBase {
  /** Before the input, e.g. „Erinnern“. */
  label: string;
  help?: string;
}

export interface NumberField extends FieldBase {
  type: "number";
  /** After the input, e.g. „Tage vorher“. */
  unit: string;
  min: number;
  max: number;
  /** Digits after the comma; whole numbers if missing. */
  decimals?: number;
  standard: number;
}

export interface TextField extends FieldBase {
  type: "text";
  maxLength: number;
  standard: string;
}

export interface YesNoField extends FieldBase {
  type: "yesNo";
  standard: boolean;
}

export interface ChoiceField extends FieldBase {
  type: "choice";
  options: readonly { value: string; label: string }[];
  standard: string;
}

export type FeatureField = NumberField | TextField | YesNoField | ChoiceField;

/**
 * Who may know that a function exists and is switched on:
 * - "everyone": every login, also customers and Subfirmen;
 * - "crew": Monteure and the office;
 * - "office": only the office.
 * Full admins know everything. This only decides what the dashboard gets to
 * see; the routes still check the rights.
 */
export type FeatureAudience = "everyone" | "crew" | "office";

/** What switching it on means for others; the settings page says so. */
export type FeatureEffect = "customers" | "mails" | "claude";

export interface FeatureDefinition {
  name: string;
  /** One sentence in everyday words. */
  description: string;
  /**
   * As long as nobody changed it. New functions start switched off, so that
   * publishing them changes nothing. Only what already existed starts on.
   */
  startsOn: boolean;
  /** Key of the function this one needs. */
  requires?: string;
  knownTo: FeatureAudience;
  effects?: readonly FeatureEffect[];
  /**
   * About the platform, not about one company: only the operator switches it,
   * and it then holds in every company.
   */
  operatorOnly?: true;
  /** Protects the company or its data, so every subscription has it. */
  inEveryPlan?: true;
  /**
   * Nothing behind it yet: the settings page says „Noch in Arbeit“. Remove
   * the line when the function works.
   */
  inProgress?: true;
  fields?: Readonly<Record<string, FeatureField>>;
  /** Do the values of the fields fit together? A sentence if not. */
  check?: (config: any) => string | null;
}

/** Keeps the exact keys and field types of an area. */
export const defineFeatures = <
  const T extends Readonly<Record<string, FeatureDefinition>>,
>(
  features: T
): T => features;

type ValueOf<F> = F extends NumberField
  ? number
  : F extends YesNoField
    ? boolean
    : F extends ChoiceField
      ? F["options"][number]["value"]
      : string;

/** Values of the fields of one function, e.g. `{ holdDays: number }`. */
export type FeatureConfigOf<D> = D extends { fields: infer Fields }
  ? { -readonly [K in keyof Fields]: ValueOf<Fields[K]> }
  : Record<string, never>;

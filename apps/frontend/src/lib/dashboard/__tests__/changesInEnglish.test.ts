/**
 * What a card of the assistant lists as changed settings. The Verlauf keeps
 * it in German, a card speaks the language of the page.
 */
import { expect, it } from "vitest";
import { RULE_EXAMPLES } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  SETUP_PARTS,
  type SetupPart,
} from "@com.synergy/frontend-backend-dashboard/builder/setupParts";
import { wordsIn } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { DEFAULT_MONTAGE_CONFIG } from "@com.synergy/frontend-backend-dashboard/montageConfig";
import { montageSettingsChanges } from "@com.synergy/frontend-backend-dashboard/montageSettingsForm";
import {
  FEATURE_KEYS,
  featureChanges,
  resolveFeatures,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { stillGerman } from "../testing/stillGerman";

const t = wordsIn("en");

const wordsOf = (
  changes: readonly { key: string; before: unknown; after: unknown }[]
) => {
  expect(changes.length).toBeGreaterThan(0);
  return changes.flatMap(({ key: name, before, after }) => [
    t(name),
    ...[before, after].flat().filter((value) => typeof value === "string"),
  ]) as string[];
};

const field = {
  target: "project",
  label: "Xyz",
  group: "Xyz",
  required: true,
  seenBy: ["office", "crew"],
  changedBy: ["office", "crew"],
  onCard: true,
  inFilter: true,
  inSearch: true,
};

it.each<[SetupPart, object]>([
  [
    "menu",
    {
      menu: {
        crew: {
          order: ["calendar", "offers"],
          names: { calendar: "Xyz" },
          hidden: ["teamSignup"],
        },
      },
    },
  ],
  [
    "customFields",
    {
      fields: [
        { ...field, id: "a", type: "choice", options: [{ label: "Xyz" }] },
        { ...field, id: "b", type: "number", unit: "kWp", help: "Xyz" },
      ],
    },
  ],
  [
    "roles",
    { roles: [{ id: "a", name: "Xyz", rights: ["submit:*", "offer:*"] }] },
  ],
  [
    "automations",
    {
      rules: RULE_EXAMPLES.map((rule, index) => ({
        ...rule,
        id: `r${index}`,
        name: "Xyz",
        isOn: true,
      })),
    },
  ],
  ["notices", { choices: { message: { dashboard: false, mail: "off" } } }],
])("%s", (part, stored) => {
  const { read, changes } = SETUP_PARTS[part];
  const [before, after] = [read(null), read(stored)] as [never, never];
  expect(
    stillGerman(
      [
        ...wordsOf(changes(before, after, [], t)),
        ...wordsOf(changes(after, before, [], t)),
      ],
      part === "automations" ? stored : []
    )
  ).toEqual([]);
  expect(JSON.stringify(changes(before, after, []))).not.toBe(
    JSON.stringify(changes(before, after, [], t))
  );
});

it("rules of the Montagekalender", () => {
  const before = { ...DEFAULT_MONTAGE_CONFIG, durationRules: [] };
  expect(
    stillGerman(
      wordsOf(montageSettingsChanges(before, DEFAULT_MONTAGE_CONFIG, t)),
      []
    )
  ).toEqual([]);
});

it("for whom a feature is hidden", () => {
  const states = resolveFeatures({});
  const [key] = FEATURE_KEYS;
  const { changes } = featureChanges(
    states,
    { [key]: { ...states[key], hiddenFor: ["crew", "customer"] } },
    [],
    t
  );
  expect(stillGerman(wordsOf(changes), [])).toEqual([]);
});

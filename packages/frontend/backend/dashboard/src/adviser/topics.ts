/**
 * What the Berater on the website can help with — pure, no database. A
 * visitor starts with a topic („Was beschäftigt Sie?“) and ends up at one of
 * four products, the PV-Konfigurator or the contact page.
 */

export const ADVISER_TOPICS = [
  "costs",
  "heating",
  "power",
  "storage",
  "renovation",
  "unsure",
] as const;
export type AdviserTopic = (typeof ADVISER_TOPICS)[number];

export const ADVISER_BUILDINGS = [
  "house",
  "row",
  "apartments",
  "business",
] as const;
export type AdviserBuilding = (typeof ADVISER_BUILDINGS)[number];

export const ADVISER_PRODUCTS = [
  "heat-pump",
  "storage",
  "renovation",
  "tariff",
] as const;
export type AdviserProduct = (typeof ADVISER_PRODUCTS)[number];

/** Where a topic leads. */
export type AdviserGoal = AdviserProduct | "pv" | "contact";

/**
 * Most topics lead straight to their goal. The two open ones ask once more,
 * with at most three ways to go on.
 */
const GOALS: Record<AdviserTopic, readonly AdviserGoal[]> = {
  heating: ["heat-pump"],
  power: ["pv"],
  storage: ["storage"],
  renovation: ["renovation"],
  costs: ["tariff", "storage", "pv"],
  unsure: ["heat-pump", "tariff", "renovation"],
};

/** The switch of each goal (platform/features/website.ts). */
export const GOAL_FEATURES = {
  "heat-pump": "adviserHeatPump",
  storage: "adviserStorage",
  renovation: "adviserRenovation",
  tariff: "adviserTariff",
  pv: "pvConfigurator",
} as const;

/** What is switched on right now, as the page hands it to the browser. */
export type OpenGoals = readonly AdviserGoal[];

/** The ways a topic offers now; empty if it has none. */
export const goalsOf = (
  topic: AdviserTopic,
  open: OpenGoals
): readonly AdviserGoal[] => GOALS[topic].filter((goal) => open.includes(goal));

/** Only topics we can say something about are offered. */
export const openTopics = (open: OpenGoals): AdviserTopic[] =>
  ADVISER_TOPICS.filter((topic) => goalsOf(topic, open).length > 0);

export const isAdviserProduct = (value: unknown): value is AdviserProduct =>
  (ADVISER_PRODUCTS as readonly unknown[]).includes(value);

import { z } from "zod";
import { ACCESS_RIGHT_LABELS } from "@com.synergy/frontend-backend-dashboard/access";
import { KEPT_SWITCHES } from "@com.synergy/frontend-backend-dashboard/assistant/keptSwitches";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { contactDataOf } from "@com.synergy/frontend-backend-dashboard/assistant/redact";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { audienceChoices } from "@com.synergy/frontend-backend-dashboard/builder/audiences";
import {
  FIELD_PEOPLE,
  FIELD_TARGETS,
  FIELD_TYPES,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import {
  differing,
  type VersionView,
} from "@com.synergy/frontend-backend-dashboard/builder/history";
import { ENTRY_NAMES } from "@com.synergy/frontend-backend-dashboard/builder/listNames";
import {
  EVERYONE,
  LISTS,
  type ListKey,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import type { OwnRole } from "@com.synergy/frontend-backend-dashboard/builder/roles";
import {
  ACTION_KINDS,
  CONDITION_KINDS,
  RULE_EVENTS,
  RULE_PLACEHOLDERS,
  type RuleSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  SETUP_PARTS,
  type SetupValues,
  type StoredSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/setupParts";
import {
  VALUE_OPS,
  VALUE_SOURCES,
} from "@com.synergy/frontend-backend-dashboard/builder/valueConditions";
import {
  isTextKey,
  placeholdersOf,
  TEXT_KEYS,
  textDefinition,
  wordsOf,
} from "@com.synergy/frontend-backend-dashboard/builder/texts";
import {
  MAIL_CHOICES,
  OCCASION_KEYS,
  OCCASIONS,
} from "@com.synergy/frontend-backend-dashboard/daily/notices";
import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import {
  COMPANY_FIELDS,
  type Company,
  companyChanges,
  parseCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/company";
import {
  FEATURE_GROUPS,
  featureChanges,
  featureDefinition,
  type FeatureKey,
  type FeatureStates,
  isFeatureKey,
  parseFeatureGroup,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { MontageConfig } from "@com.synergy/frontend-backend-dashboard/scheduling/config";
import {
  montageSettingsChanges,
  parseMontageSettings,
} from "@com.synergy/frontend-backend-dashboard/scheduling/settingsForm";
import {
  MEASURE_SOURCES,
  REQUIRED_FROM,
  REQUIREMENT_KINDS,
  type Service,
} from "@com.synergy/frontend-backend-dashboard/services/definition";
import {
  EMPTY,
  serviceFrom,
  withKeys,
} from "@com.synergy/frontend-backend-dashboard/services/newService";
import { usedServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import {
  isShippedKey,
  SHIPPED_KEYS,
  type ShippedKey,
  shippedService,
} from "@com.synergy/frontend-backend-dashboard/services/shipped";
import { STEP_PHASES } from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import {
  parseTemplate,
  templateChanges,
  type TemplateView,
} from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { TOUR_CHAPTERS } from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import {
  mayHide,
  WELCOME_MAX,
} from "@com.synergy/frontend-backend-dashboard/tour/setup";
import {
  currentLanguage,
  say,
} from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as companyRoute } from "../../settings/company/route";
import { GET as featuresRoute } from "../../settings/features/route";
import { GET as historyRoute } from "../../settings/history/route";
import { GET as montageRoute } from "../../settings/montage/route";
import { GET as setupRoute } from "../../settings/setup/[part]/route";
import { GET as templatesRoute } from "../../step-templates/route";
import { readRoute, type ToolContext } from "../_context";
import { cardLines } from "../_tools/_cards";
import { id } from "../_tools/_inputs";
import {
  changeLines,
  kept,
  needed,
  readingTool,
  valid,
  weighty,
} from "./_area";

const PAGE = "/dashboard/einstellungen";

/** The parts of the Baukasten, by the words Claude uses. */
const PARTS = {
  menue: "menu",
  leistungen: "services",
  eigene_felder: "customFields",
  rollen: "roles",
  texte: "texts",
  regeln: "automations",
  wissen_fuer_assistenten: "assistant",
  fragebogen_websites: "forms",
  mitteilungen: "notices",
  rundgang: "tour",
} as const;
type PartWord = keyof typeof PARTS;
type Part = (typeof PARTS)[PartWord];
const PART_WORDS = Object.keys(PARTS) as [PartWord, ...PartWord[]];

const setupAt = (part: Part) => ({
  path: `settings/setup/${part}`,
  params: { part },
});
const readPart = <P extends Part>(context: ToolContext, part: P) =>
  readRoute<StoredSetup<P>>(context, setupRoute, setupAt(part));

const keysOf = (labels: Record<string, string>): string =>
  Object.entries(labels)
    .map(([key, label]) => `${key} (${label})`)
    .join(", ");

/** How an entry of a part looks, told only when the part is read. */
const SHAPES: Record<PartWord, string> = {
  menue: `eintrag = liste:rolle. Listen: ${keysOf(LISTS)}. Rolle: ${EVERYONE} (alle), eine aus „auswahl“ oder role: und die Kennung einer eigenen Rolle. inhalt: { order: Schlüssel in der gewünschten Reihenfolge, names: { schlüssel: eigener Name }, hidden: Schlüssel, die weg sollen }.`,
  leistungen: `eintrag = key. inhalt: { name, description, isOn, isDraft (Entwurf, bitte prüfen), requirements (immer alle, mit id): [{ id, kind: ${keysOf(REQUIREMENT_KINDS)}, title, hint (so sieht ein gutes Foto aus), isRequired, from: ${keysOf(REQUIRED_FROM)}, phase: ${STEP_PHASES.map((phase, index) => `${index} (${phase})`).join(", ")}, step (Titel des Schritts oder ""), when }], templates (Vorlagen der Schritte): [{ key ("" = Standard), when }], questionnaire: { formId }, measure (Kennzahl): { label, unit, from: ${keysOf(MEASURE_SOURCES)}, key }, duration: { baseHours, hoursPerUnit, people }, phaseTexts (je Phase, "" = allgemeiner Text): [{ meaning, customer }] }. when: null oder { from: ${keysOf(VALUE_SOURCES)}, key, op: ${VALUE_OPS.join("|")}, value, words (die Bedingung in Worten) }. Neu anlegen ohne eintrag: inhalt mit anfang: "${EMPTY}", "copy:" und key oder ${SHIPPED_KEYS.map((key) => `"new:${key}"`).join(", ")}, dazu was anders sein soll; sie ist zuerst ausgeschaltet. Reihenfolge ändern: nur { reihenfolge: [alle key] }. Genau ansehen mit eine_leistung, auch einen Anfang.`,
  eigene_felder: `inhalt: { target: ${keysOf(FIELD_TARGETS)}, type: ${keysOf(FIELD_TYPES)}, label, help, required, group, unit, options: [{ id, label, isRetired }], seenBy und changedBy: ${keysOf(FIELD_PEOPLE)}, onCard, inFilter, inSearch }. Administratoren sehen alles.`,
  rollen: `inhalt: { name, description, rights: ${keysOf(ACCESS_RIGHT_LABELS)} }.`,
  texte: "eintrag = Schlüssel des Textes. inhalt: { subject, body }.",
  regeln: `inhalt: { name, isOn, trigger, conditions, actions }. trigger: { kind: "event", event } oder { kind: "after", event, days } oder { kind: "weekly", weekday: 1 bis 7, each: "project" oder "company" }. Ereignisse: ${RULE_EVENTS.join(", ")}. conditions (alle müssen stimmen), kind: ${keysOf(CONDITION_KINDS)}: { kind: "source", sources }, { kind: "step", is, title }, { kind: "power", op: "min"|"max", value }, { kind: "service", is, service: key }, { kind: "amount", op, cents }, { kind: "offerAnswered", is }, { kind: "person", is, personId }, { kind: "field", fieldId, op, value }. actions, kind: ${keysOf(ACTION_KINDS)}: { kind: "mail", to: "customer"|"office"|"person", personId, subject, body, confirmed }, { kind: "notify", to: "office"|"person", personId, text }, { kind: "task", title, needsPhoto }, { kind: "addPerson", personId }, { kind: "nextStep" }, { kind: "setField", fieldId, value }, { kind: "template", templateKey }. Platzhalter: ${Object.keys(
    RULE_PLACEHOLDERS
  )
    .map((key) => `{{${key}}}`)
    .join(", ")}. personId ohne Angabe: "".`,
  wissen_fuer_assistenten: "inhalt: { text }, höchstens 4.000 Zeichen.",
  fragebogen_websites:
    "inhalt: { websites: [„https://…“], privacyUrl }. Adressen, auf denen eigene Fragebögen stehen dürfen.",
  mitteilungen: `eintrag = Anlass. inhalt: { dashboard: ja/nein, app: ja/nein, mail: ${keysOf(MAIL_CHOICES)} }. Gilt für alle, die nichts Eigenes eingestellt haben.`,
  rundgang: `inhalt: { welcome (Wort zur Begrüßung, höchstens ${WELCOME_MAX} Zeichen, "" = nur unseres), hidden (Kapitel, die niemand sieht): ${keysOf(
    Object.fromEntries(
      TOUR_CHAPTERS.filter(({ key }) => mayHide(key)).map(({ key, title }) => [
        key,
        title,
      ])
    )
  )} }.`,
};

/** What there is to choose from, where the value alone does not say it. */
function surroundings(part: PartWord, value: any): unknown {
  switch (part) {
    case "menue":
      return { eintraege: ENTRY_NAMES, rollen: audienceChoices() };
    case "texte":
      return TEXT_KEYS.map((key) => ({
        eintrag: key,
        name: textDefinition(key).name,
        wann: textDefinition(key).when,
        geaendert: !!(value as SetupValues["texts"]).texts[key],
      }));
    case "mitteilungen":
      return OCCASION_KEYS.map((key) => ({
        eintrag: key,
        name: OCCASIONS[key].name,
      }));
    default:
      return undefined;
  }
}

export const readSetup = readingTool({
  name: "einrichtung_lesen",
  text: "Einstellungen der Firma. Vor jeder Änderung lesen; die Antwort sagt auch, wie ein Eintrag aussieht.",
  status: "Liest die Einstellungen …",
  uses: ["suche"],
  readings: {
    ...(Object.fromEntries(
      PART_WORDS.map((word) => [
        word,
        {
          text: SETUP_PARTS[PARTS[word]].name,
          route: setupRoute,
          at: () => setupAt(PARTS[word]),
          pick: ({ value }: StoredSetup) => ({
            so_sieht_ein_eintrag_aus: SHAPES[word],
            jetzt: value,
            auswahl: surroundings(word, value),
          }),
          isRaw: true as const,
        },
      ])
    ) as Record<PartWord, any>),
    leistungen: {
      text: "Leistungen, die die Firma anbietet",
      route: setupRoute,
      at: () => setupAt("services"),
      pick: ({ value }: StoredSetup<"services">) => ({
        so_sieht_ein_eintrag_aus: SHAPES.leistungen,
        jetzt: value.services.map(
          ({ key, name, description, isOn, isDraft, requirements }) => ({
            key,
            name,
            description,
            isOn,
            isDraft,
            requirements: requirements.length,
          })
        ),
      }),
      isRaw: true,
    },
    eine_leistung: {
      text: "eine Leistung mit allem, `suche` ist ihr key oder ein mitgelieferter Anfang („new:klima“)",
      route: setupRoute,
      at: () => setupAt("services"),
      pick: ({ value }: StoredSetup<"services">, { suche = "" }) =>
        value.services.find(({ key }) => key === suche) ??
        (suche.startsWith("new:") && isShippedKey(suche.slice(4))
          ? shippedService(suche.slice(4) as ShippedKey)
          : needed(null, "Diese Leistung gibt es nicht.")),
      isRaw: true,
    },
    ein_text: {
      text: "ein Text mit Wortlaut und Platzhaltern, `suche` ist sein Schlüssel",
      route: setupRoute,
      at: () => setupAt("texts"),
      pick: ({ value }: StoredSetup<"texts">, { suche }) => {
        if (!isTextKey(suche))
          throw new ToolError("Diesen Text gibt es nicht.");
        return {
          ...wordsOf(value, suche),
          wann: textDefinition(suche).when,
          platzhalter: Object.entries(placeholdersOf(suche)).map(
            ([key, { label }]) => `{{${key}}} ${label}`
          ),
          muss_drinbleiben: textDefinition(suche).required,
        };
      },
      isRaw: true,
    },
    funktionen: {
      text: "was ein- und ausgeschaltet ist, mit den Werten dazu",
      route: featuresRoute,
      at: () => ({ path: "settings/features" }),
      pick: (states: FeatureStates) =>
        FEATURE_GROUPS.map(({ name, features }) => ({
          bereich: name,
          funktionen: (features as readonly FeatureKey[])
            .filter((key) => !featureDefinition(key).operatorOnly)
            .map((key) => ({
              schluessel: key,
              name: featureDefinition(key).name,
              an: states[key].on,
              gesperrt:
                states[key].blocked === "plan"
                  ? "nicht im Abo"
                  : states[key].blocked === "operator"
                    ? "vom Betreiber festgelegt"
                    : KEPT_SWITCHES.includes(key)
                      ? `nur auf ${PAGE}`
                      : undefined,
              werte: Object.keys(states[key].config).length
                ? states[key].config
                : undefined,
            })),
        })),
      isRaw: true,
    },
    firmendaten: {
      text: "Name und Adresse der Firma, wie sie auf Papieren stehen",
      route: companyRoute,
      at: () => ({ path: "settings/company" }),
    },
    montagekalender: {
      text: "Arbeitstage, Dauer, Vorlauf und freie Tage des Montagekalenders",
      route: montageRoute,
      at: () => ({ path: "settings/montage" }),
      isRaw: true,
    },
    vorlagen: {
      text: "Vorlagen für die Schritte eines Projekts",
      route: templatesRoute,
      at: () => ({ path: "step-templates" }),
      pick: ({ templates }: { templates: TemplateView[] }) =>
        templates.map(({ key, name, description, isStandard, steps }) => ({
          schluessel: key,
          name,
          description,
          isStandard,
          schritte: steps.map(({ title }) => title),
        })),
      isRaw: true,
    },
    eine_vorlage: {
      text: "eine Vorlage mit allen Schritten, `suche` ist ihr Schlüssel",
      route: templatesRoute,
      at: () => ({ path: "step-templates" }),
      pick: ({ templates }: { templates: TemplateView[] }, { suche }) =>
        needed(
          templates.find(({ key }) => key === suche),
          "Diese Vorlage gibt es nicht."
        ),
      isRaw: true,
    },
    verlauf: {
      text: "wer wann was an den Einstellungen geändert hat",
      route: historyRoute,
      at: () => ({ path: "settings/history" }),
      pick: ({
        versions,
        people,
      }: {
        versions: VersionView[];
        people: Record<string, string>;
      }) =>
        versions.map(({ _id, areaName, at, by, changes, isCurrent }) => ({
          kennung: _id,
          teil: areaName,
          am: at,
          von: by ? people[by] : "",
          geaendert: changes.map(({ key }) => key),
          gilt_jetzt: isCurrent,
        })),
    },
  },
});

/* ------------------------------------------------------------------ */

const entryIn = (value: unknown): Record<string, unknown> => {
  if (!isObject(value)) {
    throw new ToolError(
      "`inhalt` ist ein Objekt mit den Angaben, die sich ändern."
    );
  }
  return value;
};

/** A list of entries with ids: one of them new, changed or gone. */
function withEntry<T extends { id: string }>(
  list: readonly T[],
  key: string | undefined,
  content: Record<string, unknown> | null,
  start: string
): unknown[] {
  const old = list.find((entry) => entry.id === key);
  if (key && !old) throw new ToolError("Diesen Eintrag gibt es nicht.");
  if (!content) {
    if (!old) throw new ToolError("Nenn den Eintrag, der weg soll.");
    return list.filter((entry) => entry !== old);
  }
  return old
    ? list.map((entry) =>
        entry === old ? { ...old, ...content, id: old.id } : entry
      )
    : [
        ...list,
        {
          ...content,
          id: newKey(start, new Set(list.map((entry) => entry.id))),
        },
      ];
}

/** One service new, changed or gone, or all of them in another order. */
function withService(
  services: readonly Service[],
  key: string | undefined,
  content: Record<string, unknown> | null
): unknown[] {
  const old = services.find((service) => service.key === key);
  if (key && !old) throw new ToolError("Diese Leistung gibt es nicht.");
  if (!content) {
    if (!old) throw new ToolError("Nenn die Leistung, die weg soll.");
    return services.filter((service) => service !== old);
  }
  const { anfang, reihenfolge, ...changes } = content;
  if (Array.isArray(reihenfolge)) {
    const at = (service: Service) => {
      const index = reihenfolge.indexOf(service.key);
      return index < 0 ? services.length : index;
    };
    return [...services].sort((a, b) => at(a) - at(b));
  }
  const name = typeof changes.name === "string" ? changes.name : "";
  if (!old && !anfang && !name) {
    throw new ToolError("Die neue Leistung braucht einen Namen.");
  }
  const start =
    old ??
    serviceFrom(
      typeof anfang === "string" ? anfang : EMPTY,
      services,
      name || "Neue Leistung"
    );
  const inside = (field: "measure" | "duration" | "questionnaire") =>
    isObject(changes[field])
      ? { [field]: { ...start[field], ...changes[field] } }
      : {};
  const next = {
    ...start,
    ...changes,
    ...inside("measure"),
    ...inside("duration"),
    ...inside("questionnaire"),
    key: start.key,
    origin: start.origin,
  } as Service;
  return old
    ? services.map((service) => (service === old ? next : service))
    : withKeys([...services, next], services);
}

/** The whole part with the one entry changed, as our own check wants it. */
function nextValue(
  part: Part,
  before: any,
  key: string | undefined,
  content: Record<string, unknown> | null
): unknown {
  switch (part) {
    case "services":
      return { services: withService(before.services, key, content) };
    case "customFields":
      return { fields: withEntry(before.fields, key, content, "feld") };
    case "roles":
      return { roles: withEntry(before.roles, key, content, "rolle") };
    case "automations":
      return { rules: withEntry(before.rules, key, content, "regel") };
    case "texts": {
      if (!isTextKey(key)) throw new ToolError("Diesen Text gibt es nicht.");
      const { [key]: _, ...rest } = before.texts;
      return {
        texts: content
          ? { ...rest, [key]: { ...wordsOf(before, key), ...content } }
          : rest,
      };
    }
    case "menu": {
      const [list, ...audience] = (key ?? "").split(":");
      const role = audience.join(":");
      if (!Object.prototype.hasOwnProperty.call(LISTS, list) || !role) {
        throw new ToolError("`eintrag` ist liste:rolle, etwa menu:everyone.");
      }
      const { [role]: old, ...rest } = before[list as ListKey];
      return {
        ...before,
        [list]: content
          ? {
              ...rest,
              [role]: { order: [], names: {}, hidden: [], ...old, ...content },
            }
          : rest,
      };
    }
    case "notices": {
      const { [key ?? ""]: old, ...rest } = before.choices;
      if (!(OCCASION_KEYS as readonly string[]).includes(key ?? "")) {
        throw new ToolError("Diesen Anlass gibt es nicht.");
      }
      return {
        choices: content
          ? { ...rest, [key as string]: { ...old, ...content } }
          : rest,
      };
    }
    default:
      if (!content)
        throw new ToolError("Hier gibt es keinen Eintrag zum Entfernen.");
      return { ...before, ...content };
  }
}

/**
 * Somebody has to have read that a rule writes to customers by itself. Claude
 * cannot say so for them: the card does, and asks twice.
 */
function confirmMails(wanted: any, before: RuleSetup): boolean {
  const mailsCustomer = (action: any) =>
    action?.kind === "mail" && action.to === "customer";
  let isAsked = false;
  for (const rule of wanted.rules) {
    const isKnown = before.rules
      .find(({ id: key }) => key === rule.id)
      ?.actions.some(
        (action: any) => mailsCustomer(action) && action.confirmed
      );
    for (const action of Array.isArray(rule.actions) ? rule.actions : []) {
      if (!mailsCustomer(action)) continue;
      isAsked ||= !isKnown;
      action.confirmed = true;
    }
  }
  return isAsked;
}

const WHO: Record<Part, string> = {
  services:
    "Betroffen sind neue Anfragen. Projekte, die es schon gibt, behalten ihre Schritte.",
  menu: "Betroffen sind alle in der Firma, die diese Liste sehen.",
  customFields: "Betroffen sind alle, die das Feld sehen dürfen.",
  roles:
    "Betroffen sind alle Personen mit dieser Rolle; sie dürfen dann mehr oder weniger.",
  texts: "Betroffen sind alle, die diese Nachricht künftig bekommen.",
  automations:
    "Eine Regel läuft danach von selbst und kann Kunden und Mitarbeiter anschreiben.",
  assistant: "Betroffen sind alle in der Firma, die den Assistenten fragen.",
  forms: "Betroffen sind die eigenen Fragebögen der Firma.",
  notices: "Betroffen sind alle, die selbst nichts eingestellt haben.",
  tour: "Betroffen sind alle, die den Rundgang noch machen.",
};

export const changeSetup = proposeTool({
  name: "einrichtung_aendern",
  description:
    "Karte: einen Eintrag der Einrichtung anlegen, ändern oder entfernen: Menü, Startseite, Leistungen, eigene Felder, Rollen, Texte, Regeln, Wissen für den Assistenten, Websites für Fragebögen, Mitteilungen, Rundgang. Vorher den Teil mit einrichtung_lesen lesen; dort steht, wie `inhalt` aussieht. Nur schicken, was sich ändert.",
  input: z.object({
    teil: z.enum(PART_WORDS),
    eintrag: z
      .string()
      .max(80)
      .describe("Kennung oder Schlüssel; ohne Angabe ein neuer Eintrag")
      .optional(),
    inhalt: z
      .record(z.string(), z.unknown())
      .describe("Die Angaben, die sich ändern")
      .optional(),
    entfernen: z
      .boolean()
      .describe("Den Eintrag entfernen oder auf den Standard zurückstellen")
      .optional(),
  }),
  status: "Bereitet die Einstellung vor …",
  async run({ teil, eintrag, inhalt, entfernen }, context: ToolContext) {
    const part = PARTS[teil];
    const { value: before, version } = await readPart(context, part);
    const content = entfernen
      ? null
      : kept(entryIn(inhalt), [before, eintrag], PAGE);
    const definition = SETUP_PARTS[part] as (typeof SETUP_PARTS)["texts"];
    const wanted = nextValue(part, before, eintrag, content);
    const mailsCustomers =
      part === "automations" && confirmMails(wanted, before as RuleSetup);
    const value = valid(definition.parse(wanted));
    const roles =
      part === "menu"
        ? await readPart(context, "roles").then(
            (setup) => setup.value.roles,
            // Own roles are switched off: then only the usual ones have names.
            (): OwnRole[] => []
          )
        : [];
    const used =
      part === "services" &&
      (await usedServices(
        before as SetupValues["services"],
        value as unknown as SetupValues["services"]
      ));
    if (used) valid<never>({ error: Object.values(used).join(" ") });
    const changes = differing(
      definition.changes(before as SetupValues["texts"], value, roles, say)
    );
    if (!changes.length) throw new ToolError("Das ist schon so eingestellt.");
    return {
      ...weighty({
        title: say(`Einstellungen: ${definition.name}`),
        verb: say(entfernen ? "Entfernen" : "Speichern"),
        lines: cardLines(
          ...changeLines(changes),
          mailsCustomers && {
            label: say("Wichtig"),
            value: say(
              "Diese Regel schreibt Kunden von selbst an, ohne dass vorher jemand gefragt wird."
            ),
          }
        ),
        meaning: {
          what: say(
            entfernen
              ? "Der Eintrag ist danach weg und gilt nicht mehr."
              : "Es gilt sofort nach dem Speichern."
          ),
          who: say(WHO[part]),
          undo: say(
            `Zurückstellen können Sie es auf der Seite „Einstellungen“ unter „Verlauf“.`
          ),
        },
        action: proposalAction(`setup_${part}`, {}, { value, version }),
      }),
      ...(entfernen || mailsCustomers ? { twice: true as const } : {}),
    };
  },
});

export const switchFeature = proposeTool({
  name: "funktion_schalten",
  description: `Karte: eine Funktion ein- oder ausschalten oder ihre Werte ändern (einrichtung_lesen, funktionen). Schutzfunktionen, die Anmeldung mit dem Firmenkonto und den Verlauf ändert die Person nur selbst: ${PAGE}.`,
  input: z.object({
    schluessel: z.string().max(60),
    an: z.boolean().optional(),
    werte: z
      .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
      .describe("Nur Werte, die sich ändern")
      .optional(),
  }),
  status: "Sieht bei den Funktionen nach …",
  async run({ schluessel, an, werte }, context: ToolContext) {
    const states = await readRoute<FeatureStates>(context, featuresRoute, {
      path: "settings/features",
    });
    if (!isFeatureKey(schluessel)) {
      throw new ToolError("Diese Funktion gibt es nicht.");
    }
    if (KEPT_SWITCHES.includes(schluessel)) {
      throw new ToolError(
        `Das ändert die Person nur selbst, auf der Seite ${PAGE}.`
      );
    }
    const state = states[schluessel];
    const { name } = featureDefinition(schluessel);
    if (state.blocked) {
      throw new ToolError(
        state.blocked === "plan"
          ? `„${name}“ ist nicht im Abo enthalten.`
          : `„${name}“ hat der Betreiber festgelegt.`
      );
    }
    const group = needed(
      FEATURE_GROUPS.find(({ features }) =>
        (features as readonly string[]).includes(schluessel)
      ),
      "Diese Funktion gibt es nicht."
    );
    const next = {
      on: an ?? state.on,
      config: { ...state.config, ...werte },
      ...(state.hiddenFor?.length ? { hiddenFor: state.hiddenFor } : {}),
    };
    const parsed = parseFeatureGroup({
      group: group.key,
      features: { [schluessel]: next },
    });
    if ("errors" in parsed) return valid<never>(parsed);
    const { changed, changes } = featureChanges(states, parsed.values, [], say);
    if (!changed.length) throw new ToolError("Das ist schon so eingestellt.");
    const isOff = state.on && !next.on;
    return weighty({
      title: say(
        isOff
          ? "Funktion ausschalten"
          : next.on && !state.on
            ? "Funktion einschalten"
            : "Werte einer Funktion ändern"
      ),
      verb: say(isOff ? "Ausschalten" : "Speichern"),
      lines: cardLines(
        { label: say("Funktion"), value: say(name) },
        ...changeLines(changes)
      ),
      meaning: {
        what: say(
          isOff
            ? "Die Funktion verschwindet für alle. Was damit angelegt wurde, bleibt gespeichert."
            : "Es gilt sofort nach dem Speichern."
        ),
        who: say("Betroffen sind alle in der Firma und ihre Kunden."),
        undo: say("Sie können das jederzeit wieder zurückstellen."),
      },
      action: proposalAction(
        "feature",
        {},
        { group: group.key, features: { [schluessel]: next } }
      ),
    });
  },
});

const EDITABLE = [
  "name",
  "street",
  "postalCode",
  "city",
  "web",
  "registerNumber",
  "registerCourt",
] as const satisfies readonly (keyof Company)[];

export const changeCompany = proposeTool({
  name: "firmendaten_aendern",
  description: `Karte: Name, Adresse, Website oder Firmenbuch der Firma ändern. Telefon und E-Mail nimmt das Programm aus der Frage, sag dafür nur \`telefon\` oder \`email\`. Bankverbindung und UID ändert die Person nur selbst: ${PAGE}/firma.`,
  input: z.object({
    felder: z
      .object(
        Object.fromEntries(
          EDITABLE.map((field) => [
            field,
            z
              .string()
              .max(COMPANY_FIELDS[field].maxLength)
              .describe(COMPANY_FIELDS[field].label)
              .optional(),
          ])
        ) as Record<(typeof EDITABLE)[number], z.ZodOptional<z.ZodString>>
      )
      .optional(),
    telefon: z.boolean().optional(),
    email: z.boolean().optional(),
  }),
  status: "Bereitet die Firmendaten vor …",
  async run({ felder, telefon, email }, context: ToolContext) {
    const before = await readRoute<Company>(context, companyRoute, {
      path: "settings/company",
    });
    const { phones, emails } = contactDataOf(context.question);
    const sent: Partial<Company> = {
      ...felder,
      ...(telefon
        ? {
            phone: needed(
              phones[0],
              "In der Frage steht keine Telefonnummer. Frag danach."
            ),
          }
        : {}),
      ...(email
        ? {
            email: needed(
              emails[0],
              "In der Frage steht keine E-Mail-Adresse. Frag danach."
            ),
          }
        : {}),
    };
    const value = valid(parseCompany({ ...before, ...sent }));
    const changes = differing(companyChanges(before, value));
    if (!changes.length) throw new ToolError("Das ist schon so eingetragen.");
    const fields = Object.keys(sent) as (keyof Company)[];
    return weighty({
      title: say("Firmendaten ändern"),
      verb: say("Speichern"),
      lines: changeLines(changes),
      meaning: {
        what: say(
          "Die Angaben stehen ab sofort auf neuen Angeboten, Rechnungen und Unterlagen."
        ),
        who: say("Betroffen sind alle, die Papiere der Firma bekommen."),
        undo: say(
          "Sie können es wieder ändern; schon verschickte Papiere bleiben, wie sie sind."
        ),
      },
      action: proposalAction(
        "company",
        {},
        Object.fromEntries(fields.map((field) => [field, value[field]]))
      ),
    });
  },
});

export const changeCalendarRules = proposeTool({
  name: "montageregeln_aendern",
  description:
    "Karte: Regeln des Montagekalenders ändern, etwa Arbeitstage, freie Tage, Vorlauf oder Dauer je Anlagengröße. Vorher mit einrichtung_lesen (montagekalender) lesen und nur schicken, was sich ändert, in derselben Form.",
  input: z.object({
    aenderung: z.record(z.string(), z.unknown()),
  }),
  status: "Bereitet die Regeln vor …",
  async run({ aenderung }, context: ToolContext) {
    const { value: before } = await readRoute<{ value: MontageConfig }>(
      context,
      montageRoute,
      { path: "settings/montage" }
    );
    const value = valid(parseMontageSettings({ ...before, ...aenderung }));
    const changes = differing(montageSettingsChanges(before, value, say));
    if (!changes.length) throw new ToolError("Das ist schon so eingestellt.");
    return weighty({
      title: say("Regeln im Montagekalender ändern"),
      verb: say("Speichern"),
      lines: changeLines(changes),
      meaning: {
        what: say(
          "Neue Termine richten sich sofort danach. Bestehende bleiben."
        ),
        who: say("Betroffen sind Büro und Kunden beim Buchen."),
        undo: say("Sie können es jederzeit wieder zurückstellen."),
      },
      action: proposalAction("montageSettings", {}, { ...value }),
    });
  },
});

export const changeTemplate = proposeTool({
  name: "vorlage_aendern",
  description:
    "Karte: eine Vorlage für Schritte kopieren, zum Standard für neue Anfragen machen, umbenennen oder einen Schritt darin ändern, dazugeben oder herausnehmen. Vorher mit einrichtung_lesen (eine_vorlage) lesen.",
  input: z.object({
    vorlage: z.string().max(64).describe("Schlüssel"),
    aktion: z.enum([
      "kopieren",
      "als_standard",
      "umbenennen",
      "schritt_aendern",
      "schritt_dazu",
      "schritt_weg",
    ]),
    name: z.string().max(100).optional(),
    schritt: z
      .string()
      .max(64)
      .describe("Schlüssel des Schritts; bei schritt_dazu der davor")
      .optional(),
    inhalt: z
      .record(z.string(), z.unknown())
      .describe("Angaben des Schritts, in der Form der Vorlage")
      .optional(),
  }),
  status: "Bereitet die Vorlage vor …",
  async run(input, context: ToolContext) {
    const { templates } = await readRoute<{ templates: TemplateView[] }>(
      context,
      templatesRoute,
      { path: "step-templates" }
    );
    if (!context.ctx.isAdmin) {
      throw new ToolError("Vorlagen ändern nur Administratoren.");
    }
    const template = needed(
      templates.find(({ key }) => key === input.vorlage),
      "Diese Vorlage gibt es nicht."
    );
    const templateLine = { label: say("Vorlage"), value: template.name };
    const projects = say(
      "Betroffen sind Anfragen, bei denen die Vorlage ab jetzt verwendet wird. Laufende Projekte bleiben."
    );
    if (input.aktion === "kopieren") {
      return {
        title: say("Vorlage kopieren"),
        lines: [
          templateLine,
          {
            label: say("Die Kopie heißt"),
            value: say(`Kopie von ${template.name}`),
          },
        ],
        action: proposalAction("templateCopy", {}, { copyOf: template.key }),
      };
    }
    if (input.aktion === "als_standard") {
      return weighty({
        title: say("Standard für neue Anfragen"),
        verb: say("Festlegen"),
        lines: [templateLine],
        meaning: {
          what: say("Neue Anfragen schlagen ab jetzt diese Vorlage vor."),
          who: projects,
          undo: say("Sie können jederzeit eine andere wählen."),
        },
        action: proposalAction(
          "templateStandard",
          { templateKey: template.key },
          { isStandard: true }
        ),
      });
    }

    const steps = template.steps.map(
      (entry): Record<string, unknown> => ({ ...entry })
    );
    const at = steps.findIndex(({ key }) => key === input.schritt);
    const step = () => {
      if (at < 0) throw new ToolError("Diesen Schritt gibt es dort nicht.");
      return steps[at];
    };
    const content = kept(
      input.inhalt ?? {},
      template.steps,
      "/dashboard/vorlagen"
    );
    if (input.aktion === "schritt_aendern") {
      steps[at] = { ...step(), ...content, key: step().key };
    } else if (input.aktion === "schritt_weg") {
      step();
      steps.splice(at, 1);
    } else if (input.aktion === "schritt_dazu") {
      steps.splice(at < 0 ? steps.length : at + 1, 0, {
        tasks: [],
        phase: null,
        meaning: "",
        customer: "",
        informCustomer: false,
        ...content,
        key: newKey("schritt", new Set(steps.map(({ key }) => String(key)))),
      });
    }
    const value = valid(
      parseTemplate({
        name: input.name ?? template.name,
        description: template.description,
        steps,
      })
    );
    const changes = templateChanges(template, value);
    if (!changes.length) throw new ToolError("Das ist schon so.");
    const isLess = input.aktion === "schritt_weg";
    return {
      ...weighty({
        title: say("Vorlage ändern"),
        verb: say(isLess ? "Entfernen" : "Speichern"),
        lines: [templateLine, ...changeLines(changes)],
        meaning: {
          what: say("Die Vorlage gilt sofort so."),
          who: projects,
          undo: say(
            `Zurückstellen können Sie es auf der Seite „Einstellungen“ unter „Verlauf“.`
          ),
        },
        action: proposalAction(
          "templateChange",
          { templateKey: template.key },
          { ...value, version: template.version }
        ),
      }),
      ...(isLess ? { twice: true as const } : {}),
    };
  },
});

export const restoreSettings = proposeTool({
  name: "einstellung_zurueckholen",
  description:
    "Karte: einen früheren Stand der Einstellungen wiederherstellen. Die Kennung kommt aus einrichtung_lesen (verlauf).",
  input: z.object({ stand: id("Kennung") }),
  status: "Sucht den früheren Stand …",
  async run({ stand }, context: ToolContext) {
    const { versions } = await readRoute<{ versions: VersionView[] }>(
      context,
      historyRoute,
      { path: "settings/history" }
    );
    const version = needed(
      versions.find(({ _id }) => _id === stand),
      "Diesen Stand gibt es nicht."
    );
    if (version.isCurrent) throw new ToolError("Dieser Stand gilt gerade.");
    return weighty({
      title: say("Früheren Stand zurückholen"),
      verb: say("Zurückholen"),
      lines: [
        { label: say("Teil"), value: say(version.areaName) },
        {
          label: say("Stand von"),
          value: new Date(version.at).toLocaleString(
            currentLanguage() === "en" ? "en-GB" : "de-AT",
            {
              timeZone: "Europe/Vienna",
              dateStyle: "medium",
              timeStyle: "short",
            }
          ),
        },
      ],
      meaning: {
        what: say(
          "Alles, was seither an diesem Teil geändert wurde, gilt nicht mehr."
        ),
        who: say(
          version.area === "roles"
            ? WHO.roles
            : "Betroffen sind alle in der Firma."
        ),
        undo: say(
          "Der jetzige Stand bleibt im „Verlauf“ und lässt sich wieder holen."
        ),
      },
      action: proposalAction("settingsBack", {}, { id: version._id }),
    });
  },
});

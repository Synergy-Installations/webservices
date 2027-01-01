/** Small steps of the page „Leistungen“. Pure. */
import {
  emptyService,
  type Service,
  serviceKeyFor,
  type ServiceRequirement,
} from "@com.synergy/frontend-backend-dashboard/services/definition";
import {
  SHIPPED_KEYS,
  type ShippedKey,
  shippedName,
  shippedService,
} from "@com.synergy/frontend-backend-dashboard/services/shipped";

export const EMPTY = "leer";

/** „Neue Leistung …“: empty, one that comes along, a copy of an own one. */
export const newServiceChoices = (
  services: readonly Service[],
  t: (text: string) => string
): (readonly [string, string])[] => [
  [EMPTY, t("Leer beginnen")],
  ...SHIPPED_KEYS.map(
    (key) =>
      [`neu:${key}`, `${t("Mitgeliefert:")} ${t(shippedName(key))}`] as const
  ),
  ...services.map(
    ({ key, name }) => [`kopie:${key}`, `${t("Kopie von:")} ${name}`] as const
  ),
];

const freeName = (name: string, services: readonly Service[]): string => {
  const taken = services.map((service) => service.name.toLowerCase());
  let free = name;
  for (let n = 2; taken.includes(free.toLowerCase()); n++)
    free = `${name} ${n}`;
  return free;
};

/** A new one, switched off, with a name and key nobody has yet. */
export function serviceFrom(
  choice: string,
  services: readonly Service[],
  emptyName: string
): Service {
  const taken = services.map(({ key }) => key);
  const [from, wanted] = choice.split(":");
  if (from === "neu" && SHIPPED_KEYS.includes(wanted as ShippedKey)) {
    const shipped = wanted as ShippedKey;
    const key = taken.includes(shipped)
      ? serviceKeyFor(shippedName(shipped), taken)
      : shipped;
    const service = shippedService(shipped, key);
    return { ...service, name: freeName(service.name, services) };
  }
  const original =
    from === "kopie" ? services.find(({ key }) => key === wanted) : null;
  const name = freeName(original?.name ?? emptyName, services);
  const key = serviceKeyFor(name, taken);
  return original
    ? {
        ...original,
        key,
        name,
        isOn: false,
        // Its own questionnaire, so an Anfrage belongs to one of both.
        questionnaire: { ...original.questionnaire, formId: "" },
      }
    : emptyService(key, name);
}

/**
 * Before saving: a service nobody has saved yet gets its key from the name it
 * has now. From then on the key never changes.
 */
export function withKeys(
  services: readonly Service[],
  stored: readonly Service[]
): Service[] {
  const fixed = stored.map(({ key }) => key);
  const taken = [...fixed];
  return services.map((service) => {
    if (fixed.includes(service.key)) return service;
    const key = serviceKeyFor(service.name, taken);
    taken.push(key);
    return { ...service, key };
  });
}

export function moved(
  services: readonly Service[],
  key: string,
  by: 1 | -1
): Service[] {
  const next = [...services];
  const from = next.findIndex((service) => service.key === key);
  const to = from + by;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function newRequirement(
  requirements: readonly ServiceRequirement[]
): ServiceRequirement {
  const taken = requirements.map(({ id }) => id);
  let n = requirements.length + 1;
  while (taken.includes(`punkt-${n}`)) n++;
  return {
    id: `punkt-${n}`,
    kind: "photo",
    title: "",
    hint: "",
    picture: "",
    isRequired: true,
    from: "customer",
    phase: 0,
    step: "",
    when: null,
  };
}

/** Errors of one service, by its field. */
export const errorsOf = (
  errors: Readonly<Record<string, string | undefined>>,
  key: string
): Record<string, string | undefined> =>
  Object.fromEntries(
    Object.entries(errors).flatMap(([field, text]) =>
      field.startsWith(`${key}.`) ? [[field.slice(key.length + 1), text]] : []
    )
  );

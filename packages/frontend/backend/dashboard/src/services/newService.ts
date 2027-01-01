/** „Neue Leistung“, for the page and the assistant. Pure. */
import { emptyService, type Service, serviceKeyFor } from "./definition";
import { isShippedKey, shippedName, shippedService } from "./shipped";

/** What to begin with: this, „new:<shipped>“ or „copy:<own>“. */
export const EMPTY = "empty";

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
  if (from === "new" && isShippedKey(wanted)) {
    const key = taken.includes(wanted)
      ? serviceKeyFor(shippedName(wanted), taken)
      : wanted;
    const service = shippedService(wanted, key);
    return { ...service, name: freeName(service.name, services) };
  }
  const original =
    from === "copy" ? services.find(({ key }) => key === wanted) : null;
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

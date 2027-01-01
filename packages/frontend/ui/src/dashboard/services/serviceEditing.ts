/** Small steps of the page „Leistungen“. Pure. */
import type {
  Service,
  ServiceRequirement,
} from "@com.synergy/frontend-backend-dashboard/services/definition";
import { EMPTY } from "@com.synergy/frontend-backend-dashboard/services/newService";
import type { FormIcon } from "@com.synergy/frontend-backend-dashboard/forms/icons";
import {
  SHIPPED_KEYS,
  type ShippedKey,
  shippedName,
  shippedService,
} from "@com.synergy/frontend-backend-dashboard/services/shipped";

/** The shipped ones the company does not have yet, to start with one click. */
export const shippedChoices = (
  services: readonly Service[]
): { key: ShippedKey; choice: string; name: string; icon: FormIcon }[] =>
  SHIPPED_KEYS.filter(
    (key) => !services.some(({ origin }) => origin === key)
  ).map((key) => ({
    key,
    choice: `new:${key}`,
    name: shippedName(key),
    icon: shippedService(key).icon,
  }));

/** „Neue Leistung …“: empty, one that comes along, a copy of an own one. */
export const newServiceChoices = (
  services: readonly Service[],
  t: (text: string) => string
): (readonly [string, string])[] => [
  [EMPTY, t("Leer beginnen")],
  ...SHIPPED_KEYS.map(
    (key) =>
      [`new:${key}`, `${t("Mitgeliefert:")} ${t(shippedName(key))}`] as const
  ),
  ...services.map(
    ({ key, name }) => [`copy:${key}`, `${t("Kopie von:")} ${name}`] as const
  ),
];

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

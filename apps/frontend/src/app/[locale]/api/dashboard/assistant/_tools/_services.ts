import { z } from "zod";
import { ToolError } from "@com.synergy/frontend-backend-dashboard/assistant/tool";

/** „Wärmepumpe“ or its key, as Claude heard it. */
export const serviceNames = z.array(z.string().max(80)).max(30);

/** The services behind these names, or which ones there are. */
export function chosenFrom<T extends { key: string; name: string }>(
  wanted: readonly string[],
  services: readonly T[]
): T[] {
  const plain = (text: string) => text.trim().toLowerCase();
  return wanted.map((name) => {
    const found = services.find(
      (service) =>
        service.key === name.trim() || plain(service.name) === plain(name)
    );
    if (found) return found;
    throw new ToolError(
      services.length
        ? `Die Leistung „${name}“ gibt es nicht. Es gibt: ${services
            .map((service) => service.name)
            .join(", ")}.`
        : "Es ist keine Leistung eingeschaltet."
    );
  });
}

/** The same for the services of one Anfrage. */
export function chosenInProject<T extends { key: string; name: string }>(
  wanted: readonly string[],
  services: readonly T[] | null | undefined
): T[] {
  if (wanted.length && !services?.length) {
    throw new ToolError(
      "Bei dieser Anfrage sind keine Leistungen zugeordnet. Lass die Angabe weg."
    );
  }
  return chosenFrom(wanted, services ?? []);
}

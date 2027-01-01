/** What the office has put together in „Etwas anfordern“. Pure. */
import {
  type RequestInput,
  type RequestKind,
  type RequestTo,
  takesFiles,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import type { RequestSuggestion } from "@com.synergy/frontend-backend-dashboard/requests/suggestions";

/** Something that no service has on its list. */
export interface OwnRequest {
  clientId: string;
  kind: RequestKind;
  title: string;
  hint: string;
  to: RequestTo;
  toUserId: string;
  /** One per line. */
  options: string;
  unit: string;
  days: string[];
  reserves: boolean;
  vaultId: string;
  isRequired: boolean;
}

export const emptyRequest = (clientId: string): OwnRequest => ({
  clientId,
  kind: "photo",
  title: "",
  hint: "",
  to: "customer",
  toUserId: "",
  options: "",
  unit: "",
  days: [""],
  reserves: false,
  vaultId: "",
  isRequired: true,
});

/** As the server takes it. */
export function requestsToAsk({
  suggestions,
  picked,
  own,
  dueDate,
  clientId,
}: {
  suggestions: readonly RequestSuggestion[];
  /** Keys of what is ticked. */
  picked: readonly string[];
  own: readonly OwnRequest[];
  /** "" = without. */
  dueDate: string;
  /** Of this opening of the window: a second click asks for nothing twice. */
  clientId: string;
}): Partial<RequestInput>[] {
  const until = dueDate || null;
  return [
    ...suggestions
      .filter(({ key }) => picked.includes(key))
      .map(({ request }, index) => ({
        ...request,
        dueDate: until,
        clientId: `${clientId}-s${index}`,
      })),
    ...own.map(
      ({
        options,
        toUserId,
        vaultId,
        days,
        ...request
      }): Partial<RequestInput> => ({
        ...request,
        dueDate: until,
        days: days.filter(Boolean),
        options: options
          .split("\n")
          .map((option) => option.trim())
          .filter(Boolean),
        toUserId: request.to === "person" ? toUserId || null : null,
        vaultId: takesFiles(request.kind) ? vaultId || null : null,
      })
    ),
  ];
}

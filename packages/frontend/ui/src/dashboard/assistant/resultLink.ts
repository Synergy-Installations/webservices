/** Where the person goes on after a card was carried out — pure. */
import type { ProposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";

import { IMPORT_PAGE } from "../imports/texts";

export interface ResultLink {
  label: string;
  href: string;
  /** A new Anfrage: files that wait can go there. */
  newSubmitId?: string;
}

const SUBMITS = "/dashboard/submits";

/** Only where something new was made that has to be looked at. */
export function resultLink(
  { method, path }: Pick<ProposalAction, "method" | "path">,
  data: unknown
): ResultLink | null {
  if (method !== "POST") return null;
  if (path === "/api/dashboard/submits/manual") {
    const id = isObject(data) ? data._id : null;
    return isDocumentId(id)
      ? {
          label: "Neue Anfrage öffnen",
          href: `${SUBMITS}/${id}`,
          newSubmitId: id,
        }
      : null;
  }
  if (path === "/api/dashboard/questionnaires") {
    const id = isObject(data) ? data.id : null;
    return isDocumentId(id)
      ? { label: "Entwurf ansehen", href: `/dashboard/frageboegen/${id}` }
      : null;
  }
  if (path === "/api/dashboard/subscription/change") {
    // The change counts once this is paid, on the page of the payment service.
    const url = isObject(data) ? data.url : null;
    return typeof url === "string" && url.startsWith("https://")
      ? { label: "Jetzt bezahlen", href: url }
      : null;
  }
  const [, importId] =
    /^\/api\/dashboard\/imports\/([0-9a-f]{24})(?:\/undo)?$/i.exec(path) ?? [];
  if (importId) {
    return { label: "Import ansehen", href: `${IMPORT_PAGE}/${importId}` };
  }
  const [, id, rest] =
    /^\/api\/dashboard\/submits\/([0-9a-f]{24})\/(.+)$/i.exec(path) ?? [];
  if (rest === "offers/draft") {
    return { label: "Entwurf ansehen", href: `${SUBMITS}/${id}/angebot` };
  }
  if (rest === "invoices") {
    return { label: "Entwurf ansehen", href: `${SUBMITS}/${id}/abschluss` };
  }
  if (rest === "signatures/acceptances") {
    return { label: "Entwurf ansehen", href: `${SUBMITS}/${id}/unterlagen` };
  }
  return rest === "papers" || /^papers\/[^/]+\/draft$/.test(rest ?? "")
    ? { label: "Entwurf ansehen", href: `${SUBMITS}/${id}/unterlagen` }
    : null;
}

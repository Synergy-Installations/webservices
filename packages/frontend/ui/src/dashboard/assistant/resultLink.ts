/** Where the person goes on after a card was carried out — pure. */
import type { ProposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";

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
  const [, id, rest] =
    /^\/api\/dashboard\/submits\/([0-9a-f]{24})\/(.+)$/i.exec(path) ?? [];
  if (rest === "offers/draft") {
    return { label: "Entwurf ansehen", href: `${SUBMITS}/${id}/angebot` };
  }
  return rest === "papers" || /^papers\/[^/]+\/draft$/.test(rest ?? "")
    ? { label: "Entwurf ansehen", href: `${SUBMITS}/${id}/unterlagen` }
    : null;
}

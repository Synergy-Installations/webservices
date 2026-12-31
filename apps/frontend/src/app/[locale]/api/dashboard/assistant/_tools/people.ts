import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { z } from "zod";
import {
  auditAuthor,
  type AuditEntryView,
  type AuditRefs,
  describeChange,
  describeEntry,
  formatAuditDate,
} from "@com.synergy/frontend-ui/auditDisplay";
import {
  compact,
  linkTo,
  shorten,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { readTool } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { GET as auditRoute } from "../../admin/auditLog/route";
import { GET as membersRoute } from "../../submits/[id]/members/route";
import { readAnswer, readRoute, submitOf, type ToolContext } from "../_context";
import { anfrage } from "./_inputs";

export interface Member {
  _id: string;
  firstName?: string | null;
  lastName?: string | null;
  hasAccount?: boolean;
  isProjectMember?: boolean;
  isCustomer?: boolean;
  isAssignedCompany?: boolean;
}

export const readMembers = async (context: ToolContext, submitId: string) =>
  (
    await readRoute<{ users: Member[] }>(context, membersRoute, {
      path: `submits/${submitId}/members`,
      params: { id: submitId },
    })
  ).users;

export const nameOf = ({ firstName, lastName }: Member): string =>
  [firstName, lastName].filter(Boolean).join(" ").trim() || say("Ohne Namen");

export const listPeople = readTool({
  name: "personen_lesen",
  description:
    "Wer bei einer Anfrage dabei ist: Kunde, Beteiligte, Partnerfirmen. Liefert die Kennungen für schritt_planen.",
  input: z.object({ anfrage }),
  status: "Liest die Personen …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const users = await readMembers(context, submitId);
    return {
      data: compact({
        anfrage: submitId,
        personen: users.map((user) => ({
          person: user._id,
          name: nameOf(user),
          rolle: user.isCustomer
            ? "Kunde"
            : user.isAssignedCompany
              ? "beauftragte Firma"
              : user.isProjectMember
                ? "beim Projekt dabei"
                : "nur bei einzelnen Teilen dabei",
          angemeldet: user.hasAccount,
        })),
        link: linkTo.submit(submitId, "members"),
      }),
    };
  },
});

export const readHistory = readTool({
  name: "verlauf_lesen",
  description:
    "Das Änderungsprotokoll einer Anfrage: wer hat wann was geändert, das Neueste zuerst. Nur für Administratoren.",
  input: z.object({ anfrage }),
  status: "Liest den Verlauf …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const answer = await readAnswer<
      { data: AuditEntryView[]; hasMore: boolean } & AuditRefs
    >(context, auditRoute, {
      path: "admin/auditLog",
      query: { submitId, limit: "50" },
    });
    return {
      data: compact({
        anfrage: submitId,
        eintraege: answer.data.map((entry) => ({
          am: formatAuditDate(entry.createdAt),
          wer: auditAuthor(entry, answer),
          was: describeEntry(entry, answer),
          aenderungen: entry.changes.map((change) => {
            const row = describeChange(change, answer, entry.entityType);
            return `${row.label}: ${shorten(row.before, 200)} → ${shorten(row.after, 200)}`;
          }),
        })),
        aeltereVorhanden: answer.hasMore || null,
        link: "/dashboard/protokoll",
      }),
    };
  },
});

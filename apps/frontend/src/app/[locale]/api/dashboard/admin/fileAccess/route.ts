import { NextRequest } from "next/server";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import FileAccess from "@com.synergy/frontend-backend-dashboard/models/fileAccess";
import {
  FILE_LOG_PAGE_SIZE,
  type FileLogRow,
  parseFileLogQuery,
  placeOf,
} from "@com.synergy/frontend-backend-dashboard/storage/fileLog";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { badRequest, failed } from "../../_submitWrite";

interface StoredEntry extends Pick<
  FileLogRow,
  "fileName" | "action" | "count"
> {
  _id: unknown;
  submitId: unknown;
  dbUserId: unknown;
  kind: string;
  lastAt: Date;
}

/**
 * Who opened which file, newest first; for admins only. `project` and
 * `person` narrow it down, `before` (id of the last entry) gives older ones.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("fileLog");
  if (off) return off;
  const filter = parseFileLogQuery(new URL(req.url).searchParams);
  if (!filter) return badRequest("Diese Auswahl gibt es nicht.");

  try {
    const found = await FileAccess.find(filter)
      .sort({ _id: -1 })
      .limit(FILE_LOG_PAGE_SIZE + 1)
      .lean<StoredEntry[]>();
    const entries = found.slice(0, FILE_LOG_PAGE_SIZE);
    const [people, projects] = await Promise.all([
      User.find(
        { _id: { $in: entries.map(({ dbUserId }) => dbUserId) } },
        "firstName lastName emailAddress"
      ).lean<
        {
          _id: unknown;
          firstName?: string | null;
          lastName?: string | null;
          emailAddress?: string | null;
        }[]
      >(),
      Submit.find(
        { _id: { $in: entries.flatMap(({ submitId }) => submitId ?? []) } },
        SUBMIT_HEADING_FIELDS
      ).lean<
        ({ _id: unknown } & Parameters<typeof submitHeading>[0])[]
      >(),
    ]);
    const names = new Map(
      people.map(({ _id, firstName, lastName, emailAddress }) => [
        String(_id),
        [firstName, lastName].filter(Boolean).join(" ").trim() || emailAddress,
      ])
    );
    const titles = new Map(
      projects.map((project) => [String(project._id), submitHeading(project)])
    );
    const rows: FileLogRow[] = entries.map((entry) => ({
      _id: String(entry._id),
      submitId: entry.submitId ? String(entry.submitId) : null,
      project: titles.get(String(entry.submitId)) ?? "",
      personId: String(entry.dbUserId),
      person: names.get(String(entry.dbUserId)) || "Gelöschtes Konto",
      fileName: entry.fileName,
      place: placeOf(entry.kind),
      action: entry.action,
      count: entry.count,
      lastAt: entry.lastAt.toISOString(),
    }));
    return json({
      success: true,
      data: { rows, hasMore: found.length > entries.length },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);

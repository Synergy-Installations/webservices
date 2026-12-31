import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import type { NewsView } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import { recordChanges } from "../../_audit";

const valuesOf = (item: NewsView | null) => ({
  Überschrift: item?.title ?? null,
  Text: item?.text ?? null,
  Tag: item?.day ?? null,
  Veröffentlicht: item ? (item.isPublished ? "ja" : "nein") : null,
});

/** „Was ist neu“ in the Änderungsprotokoll: everybody reads it. */
export async function recordNews(
  ctx: AccessContext,
  before: NewsView | null,
  after: NewsView | null
): Promise<void> {
  const item = after ?? before;
  if (!item) return;
  const [old, now] = [valuesOf(before), valuesOf(after)];
  await recordChanges(
    ctx,
    { entityType: "news", entityId: item.id },
    !before ? "create" : after ? "update" : "delete",
    "value",
    (Object.keys(old) as (keyof typeof old)[]).map((key) => ({
      key,
      before: old[key],
      after: now[key],
    })),
    item.title
  );
}

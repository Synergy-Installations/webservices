/** „812 KB“, „2,4 MB“ — empty when the size is not known. */
export function fileSizeLabel(bytes: unknown): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return "";
  }
  if (bytes < 1000) return `${Math.round(bytes)} Byte`;
  const kb = bytes / 1000;
  if (kb < 999.5) return `${Math.round(kb)} KB`;
  const [value, unit] = kb < 999_950 ? [kb / 1000, "MB"] : [kb / 1e6, "GB"];
  return `${value.toLocaleString("de-AT", { maximumFractionDigits: 1 })} ${unit}`;
}

export type FileKind = "image" | "pdf" | "table" | "file";

/** What symbol a file gets. Some phones send no type: then the ending decides. */
export function fileKind(type: unknown, name: unknown): FileKind {
  const mime = typeof type === "string" ? type.toLowerCase() : "";
  const ending =
    typeof name === "string" ? (/\.([^.]+)$/.exec(name)?.[1] ?? "") : "";
  const ext = ending.toLowerCase();
  if (
    mime.startsWith("image/") ||
    (!mime && ["jpg", "jpeg", "png", "gif", "webp"].includes(ext))
  ) {
    return "image";
  }
  if (mime === "application/pdf" || (!mime && ext === "pdf")) return "pdf";
  if (
    /spreadsheet|ms-excel|text\/csv/.test(mime) ||
    (!mime && ["xls", "xlsx", "csv", "ods"].includes(ext))
  ) {
    return "table";
  }
  return "file";
}

/**
 * Files a browser can show itself get „Ansehen“. Not SVG: it can carry
 * scripts, so it is only downloaded.
 */
export function isViewable(type: unknown, name: unknown): boolean {
  if (typeof type === "string" && type.toLowerCase().includes("svg")) {
    return false;
  }
  const kind = fileKind(type, name);
  return kind === "image" || kind === "pdf";
}

/** „Anna Beispiel · 15. Dezember 2026 · 2,4 MB“, with what is known. */
export function fileMetaLine(file: {
  firstName?: string | null;
  lastName?: string | null;
  createdAt?: string | number | Date | null;
  size?: unknown;
}): string {
  const name = [file.firstName, file.lastName]
    .filter((part) => part && part.trim())
    .join(" ");
  const date = file.createdAt ? new Date(file.createdAt) : null;
  const day =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString("de-AT", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "";
  return [name, day, fileSizeLabel(file.size)].filter(Boolean).join(" · ");
}
